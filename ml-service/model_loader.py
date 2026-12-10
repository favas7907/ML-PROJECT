import os
import threading
from typing import Optional, Dict
import torch
from transformers import AutoFeatureExtractor, AutoModelForAudioClassification


DEFAULT_MODEL_ID = "Vansh180/deepfake-audio-wav2vec2"
DEFAULT_MODEL_REVISION = "e1197e2063deb056b0a6a348f3913d27de7f3d83"


class DetectorModelAdapter:
    """Thread-safe loader and holder for the Hugging Face Wav2Vec2 audio deepfake detector."""

    def __init__(self) -> None:
        self.model_id: str = os.getenv("VOICE_DETECTOR_MODEL_ID", DEFAULT_MODEL_ID)
        self.model_version: str = os.getenv("VOICE_DETECTOR_MODEL_VERSION", DEFAULT_MODEL_REVISION[:12])
        self.cache_dir: Optional[str] = os.getenv("HF_HOME", "/tmp/hf_cache")
        self.device: str = "cuda" if torch.cuda.is_available() else "cpu"
        self.feature_extractor: Optional[AutoFeatureExtractor] = None
        self.model: Optional[AutoModelForAudioClassification] = None
        self.ready: bool = False
        self.initialization_error: Optional[str] = None
        self.id2label: Dict[int, str] = {0: "real", 1: "fake"}
        self._lock = threading.Lock()

    def load(self) -> bool:
        with self._lock:
            if self.ready and self.model is not None and self.feature_extractor is not None:
                return True
            try:
                local_dir = os.path.join(os.path.dirname(__file__), "model")
                if os.path.isfile(os.path.join(local_dir, "model.safetensors")):
                    load_source = local_dir
                    kwargs = {}
                else:
                    if self.cache_dir:
                        os.makedirs(self.cache_dir, exist_ok=True)
                    load_source = self.model_id
                    kwargs = {"cache_dir": self.cache_dir} if self.cache_dir else {}

                self.feature_extractor = AutoFeatureExtractor.from_pretrained(
                    load_source,
                    **kwargs,
                )
                model = AutoModelForAudioClassification.from_pretrained(
                    load_source,
                    **kwargs,
                )
                model.to(self.device)
                model.eval()
                self.model = model

                if hasattr(model.config, "id2label") and model.config.id2label:
                    self.id2label = {int(k): str(v) for k, v in model.config.id2label.items()}

                self.ready = True
                self.initialization_error = None
                return True
            except Exception as exc:
                self.ready = False
                self.model = None
                self.feature_extractor = None
                self.initialization_error = f"{type(exc).__name__}: {str(exc)}"
                return False


detector_adapter = DetectorModelAdapter()
