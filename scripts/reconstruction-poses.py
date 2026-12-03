"""Estimate camera poses and sparse geometry from a prepared VirtualTours capture."""
import argparse
import json
import math
from pathlib import Path

import pycolmap


def reconstruct(workspace, use_gpu, threads):
    capture = json.loads((workspace / "capture.json").read_text(encoding="utf-8"))
    params = capture.get("cameraParams", [])
    if (capture.get("cameraModel") != "PINHOLE" or len(params) != 4
            or not all(isinstance(value, (int, float)) and math.isfinite(value) and value > 0
                       for value in params)):
        raise ValueError("El manifiesto necesita cuatro intrínsecos PINHOLE válidos.")
    frames = capture.get("images", [])
    if len(frames) < 3 or len(set(frames)) != len(frames):
        raise ValueError("Se necesitan al menos tres fotogramas distintos en el manifiesto.")
    if any(Path(frame).as_posix() != f"images/{Path(frame).name}"
           or not (workspace / frame).is_file() for frame in frames):
        raise ValueError("El manifiesto contiene un fotograma inexistente o fuera de images/.")
    if use_gpu and not pycolmap.has_cuda:
        raise RuntimeError("La instalación de PyCOLMAP no incluye CUDA. Usa CPU o una compilación con CUDA.")

    images = workspace / "images"
    poses = workspace / "poses"
    poses.mkdir()  # A new run cannot overwrite existing poses.
    database = poses / "features.db"
    working_models = poses / "models"
    working_models.mkdir()
    device = pycolmap.Device.cuda if use_gpu else pycolmap.Device.cpu

    pycolmap.extract_features(
        str(database), str(images),
        image_names=[Path(frame).name for frame in frames],
        camera_mode=pycolmap.CameraMode.SINGLE, camera_model="PINHOLE",
        reader_options=pycolmap.ImageReaderOptions(camera_params=",".join(map(str, params))),
        extraction_options=pycolmap.FeatureExtractionOptions(num_threads=threads),
        device=device,
    )
    pycolmap.match_sequential(
        str(database), device=device,
        matching_options=pycolmap.FeatureMatchingOptions(num_threads=threads),
        pairing_options=pycolmap.SequentialPairingOptions(num_threads=threads),
    )
    models = pycolmap.incremental_mapping(
        str(database), str(images), str(working_models),
        options=pycolmap.IncrementalPipelineOptions(
            num_threads=threads, ba_refine_focal_length=False, ba_refine_extra_params=False,
        ),
    )
    if not models:
        raise RuntimeError("No se pudo estimar una trayectoria. Revisa el solape, la textura y la traslación.")

    best = max(models.values(), key=lambda model: (model.num_reg_images(), model.num_points3D()))
    if best.num_reg_images() < 3 or not best.num_points3D():
        raise RuntimeError("El modelo disperso tiene muy pocas poses o puntos para continuar.")
    output = poses / "sparse" / "0"
    output.mkdir(parents=True)
    best.write(str(output))

    registered = {
        image.name: image.projection_center().tolist()
        for image in best.images.values() if image.has_pose
    }
    report = {
        "registered": len(registered), "frames": len(frames), "points": best.num_points3D(),
        "coverage": len(registered) / len(frames),
        "meanReprojectionErrorPx": best.compute_mean_reprojection_error(),
        "model": "sparse/0",
        "trajectory": [
            {"image": frame, "cameraCenter": registered[Path(frame).name]}
            for frame in frames if Path(frame).name in registered
        ],
    }
    (poses / "report.json").write_text(json.dumps(report, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    print(f"{report['registered']}/{report['frames']} poses; {report['points']} puntos; "
          f"error medio {report['meanReprojectionErrorPx']:.2f} px. Informe: {poses / 'report.json'}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workspace", type=Path)
    parser.add_argument("--cuda", action="store_true")
    parser.add_argument("--threads", type=int, default=4)
    args = parser.parse_args()
    if args.threads < 1:
        parser.error("--threads debe ser positivo.")
    reconstruct(args.workspace.resolve(), args.cuda, args.threads)


if __name__ == "__main__":
    main()
