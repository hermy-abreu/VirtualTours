"""Generate a separate equirectangular MP4 with person regions filled."""
import argparse
from fractions import Fraction
import json
import os
from pathlib import Path
import subprocess
import tempfile

import cv2
import mediapipe as mp
import numpy as np

PERSON_CLASS = 15  # Pascal VOC label in the MediaPipe DeepLab v3 model.


def detect_people(frame, segmenter):
    height, width = frame.shape[:2]
    mask = np.zeros((height, width), np.uint8)
    # Overlapping views sample both sides of the equirectangular longitude seam.
    offsets = np.arange(height) - height // 2
    for index in range(6):
        columns = (offsets + index * width // 6) % width
        tile = cv2.resize(frame[:, columns], (257, 257), interpolation=cv2.INTER_AREA)
        image = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(tile, cv2.COLOR_BGR2RGB))
        segmentation = segmenter.segment(image)
        categories = segmentation.category_mask.numpy_view()
        people = cv2.resize((categories == PERSON_CLASS).astype(np.uint8),
                            (height, height), interpolation=cv2.INTER_NEAREST)
        mask[:, columns] |= people
    return mask


def fill_regions(frame, mask):
    if not mask.any():
        return frame
    height, width = mask.shape
    radius = max(2, width // 512)
    padding = width // 8
    wrapped_frame = cv2.copyMakeBorder(frame, 0, 0, padding, padding, cv2.BORDER_WRAP)
    wrapped_mask = cv2.copyMakeBorder(mask, 0, 0, padding, padding, cv2.BORDER_WRAP)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (radius * 2 + 1, radius * 2 + 1))
    wrapped_mask = cv2.dilate(wrapped_mask, kernel)
    # Fill on a smaller canvas, then replace only the affected region in the full-size frame.
    scale = min(1, 1280 / width)
    size = (round(wrapped_frame.shape[1] * scale), round(height * scale))
    small_frame = cv2.resize(wrapped_frame, size, interpolation=cv2.INTER_AREA)
    small_mask = cv2.resize(wrapped_mask, size, interpolation=cv2.INTER_NEAREST)
    filled = cv2.inpaint(small_frame, small_mask, 4, cv2.INPAINT_TELEA)
    filled = cv2.resize(filled, (wrapped_frame.shape[1], height))
    target_mask = wrapped_mask[:, padding:padding + width] != 0
    result = frame.copy()
    result[target_mask] = filled[:, padding:padding + width][target_mask]
    return result


def read_metadata(source):
    report = subprocess.check_output([
        "ffprobe", "-v", "error", "-select_streams", "v:0",
        "-show_entries", "stream=width,height,r_frame_rate,nb_frames", "-of", "json", str(source),
    ])
    metadata = json.loads(report)["streams"][0]
    width, height = metadata["width"], metadata["height"]
    rate = Fraction(metadata["r_frame_rate"])
    if width < 512 or width % 2 or height % 2 or abs(width - 2 * height) > 2 or rate <= 0:
        raise ValueError("Se necesita un MP4 equirectangular 2:1 con dimensiones pares y fps válidos.")
    frames = metadata.get("nb_frames", "")
    return width, height, str(rate), int(frames) if frames.isdigit() else None


def process(source, output, model):
    width, height, rate, expected_frames = read_metadata(source)
    capture = cv2.VideoCapture(str(source))
    if not capture.isOpened():
        raise ValueError("No se pudo abrir el vídeo.")
    options = mp.tasks.vision.ImageSegmenterOptions(
        base_options=mp.tasks.BaseOptions(model_asset_path=str(model)),
        output_category_mask=True, output_confidence_masks=False,
    )
    count = changed = 0
    try:
        with tempfile.TemporaryDirectory(dir=output.parent) as directory:
            temporary = Path(directory) / "video.mp4"
            command = [
                "ffmpeg", "-nostdin", "-v", "error", "-f", "rawvideo", "-pixel_format", "bgr24",
                "-video_size", f"{width}x{height}", "-framerate", rate, "-i", "pipe:0",
                "-i", str(source), "-map", "0:v:0", "-map", "1:a?", "-c:v", "libx264",
                "-crf", "16", "-pix_fmt", "yuv420p", "-c:a", "copy", "-movflags", "+faststart",
                str(temporary),
            ]
            with mp.tasks.vision.ImageSegmenter.create_from_options(options) as segmenter:
                with subprocess.Popen(command, stdin=subprocess.PIPE) as encoder:
                    try:
                        while True:
                            available, frame = capture.read()
                            if not available:
                                break
                            mask = detect_people(frame, segmenter)
                            changed += int(mask.any())
                            encoder.stdin.write(fill_regions(frame, mask).tobytes())
                            count += 1
                            if count % 30 == 0:
                                print(f"{count} fotogramas procesados", flush=True)
                    finally:
                        encoder.stdin.close()
                    if encoder.wait() or not count:
                        raise RuntimeError("No se pudo codificar un MP4 válido.")
            if expected_frames is not None and expected_frames != count:
                raise RuntimeError(f"Se esperaban {expected_frames} fotogramas y se leyeron {count}.")
            if not changed:
                raise RuntimeError("No se detectaron personas en este clip. Revisa el original o el modelo.")
            os.link(temporary, output)
    finally:
        capture.release()
    print(f"{output}: personas detectadas en {changed} de {count} fotogramas.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--model", required=True, type=Path, help="MediaPipe DeepLab v3 TFLite")
    args = parser.parse_args()
    if args.source.suffix.lower() != ".mp4" or args.output.suffix.lower() != ".mp4":
        parser.error("El origen y la salida deben ser MP4.")
    if args.source.resolve() == args.output.resolve() or args.output.exists():
        parser.error("Elige una salida nueva para conservar el original.")
    process(args.source, args.output, args.model)


if __name__ == "__main__":
    main()
