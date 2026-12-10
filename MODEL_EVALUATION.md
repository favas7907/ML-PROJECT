# Model Evaluation & Benchmarking Protocol (`MODEL_EVALUATION.md`)

This document specifies the evaluation methodology, metrics, ASVspoof 2021 protocol alignment, operational test results, and scientific limitations for **Voice Authenticity Lab**.

---

## 1. Active Model & Preprocessing Specification

- **Checkpoint Identifier**: `Vansh180/deepfake-audio-wav2vec2`
- **Pinned Revision**: `e1197e2063de`
- **Source URL**: `https://huggingface.co/Vansh180/deepfake-audio-wav2vec2`
- **License**: MIT
- **Architecture**: `Wav2Vec2ForSequenceClassification` (`facebook/wav2vec2-base` 7-layer 1D CNN feature encoder + 12-layer Transformer encoder + binary classification head)
- **Fine-Tuning Corpus**: Balanced ASVspoof 2021 Physical Access (PA) dataset
- **Input Signal Preprocessing**:
  - Target sample rate: `16,000 Hz` (`16 kHz`)
  - Channel layout: `Mono` (`1 channel`, float32 PCM in `[-1.0, 1.0]`)
  - Feature normalization: Zero-mean, unit-variance per-utterance normalization via `Wav2Vec2FeatureExtractor`
  - Segment window length: `4.0 seconds` (`64,000 samples` at `16 kHz`)

---

## 2. Score Semantics & Decision Thresholds

- **Output Labels (`id2label`)**:
  - Class `0`: `"real"` (bona fide human speech)
  - Class `1`: `"fake"` (synthetic, spoofed, or voice-cloned speech)
- **Score Direction**:
  - `score` (`raw_score`) is the softmax activation for Class `1` (`"fake"`) in `[0.0, 1.0]`, where higher values indicate stronger alignment with synthetic/spoofed patterns in the training distribution.
  - `genuine_score` is `1.0 - score` (Class `0` softmax activation).
- **Important Caveat**: Softmax outputs from neural classifiers are **uncalibrated activations**, not calibrated posterior probabilities.
- **Operating Thresholds**:
  - `score >= 0.60` $\rightarrow$ `likely_synthetic`
  - `score <= 0.40` $\rightarrow$ `likely_genuine`
  - `0.40 < score < 0.60` (or insufficient non-silent speech) $\rightarrow$ `inconclusive`

---

## 3. Supervised Evaluation Metrics Implemented (`/api/evaluations/run` & `/evaluation`)

When a labeled evaluation batch is executed through `POST /api/evaluations/run` (with positive class = `synthetic` and negative class = `genuine`), the backend computes:

1. **Confusion Matrix** at the configured threshold (`threshold_synthetic = 0.60`):
   - **True Positive (`TP`)**: Ground-truth `synthetic` classified as `likely_synthetic`
   - **False Positive (`FP`)**: Ground-truth `genuine` classified as `likely_synthetic`
   - **True Negative (`TN`)**: Ground-truth `genuine` classified as `likely_genuine`
   - **False Negative (`FN`)**: Ground-truth `synthetic` classified as `likely_genuine`
2. **Accuracy**: $\frac{TP + TN}{\text{Total Evaluated Samples}}$
3. **Precision (Synthetic)**: $\frac{TP}{TP + FP}$
4. **Recall / Sensitivity (Synthetic)**: $\frac{TP}{TP + FN}$
5. **Specificity (Genuine Recall)**: $\frac{TN}{TN + FP}$
6. **F1-Score**: $\frac{2 \cdot \text{Precision} \cdot \text{Recall}}{\text{Precision} + \text{Recall}}$
7. **ROC-AUC**: Threshold-independent area under the Receiver Operating Characteristic curve computed via trapezoidal rank integration over continuous `synthetic_score` values.
8. **Equal Error Rate (`EER`)**: Operating threshold crossover where False Acceptance Rate ($\text{FAR} = \text{FPR}$) equals False Rejection Rate ($\text{FRR} = \text{FNR}$).
9. **t-DCF (Tandem Detection Cost Function)**: Not computed (`NOT EVALUATED`) because t-DCF requires paired Automatic Speaker Verification (ASV) system scores alongside countermeasure (CM) scores per the official ASVspoof 2021 evaluation plan (`https://www.asvspoof.org/asvspoof2021/asvspoof2021_evaluation_plan.pdf`).

---

## 4. Distinction Between Operational Verification & Full Corpus Benchmarking

- **Operational Pipeline Verification (`VERIFIED`)**:
  - The 4-sample controlled verification suite in `src/lib/forensics.test.ts` (Test 10) and `/evaluation` verifies that `POST /api/evaluations/run` executes genuine `Vansh180/deepfake-audio-wav2vec2` inference on each audio file, records measured per-sample latency (`~293–328 ms` on local CPU), and computes exact confusion-matrix, ROC-AUC, and EER values.
- **Large-Scale External Corpus Benchmarking (`NOT EVALUATED` Locally)**:
  - Reference benchmark corpora (DeepSpeak v1.0, DeepSpeak v2.0, ASVspoof 2021 full evaluation partitions) are multi-gigabyte external datasets not bundled inside this repository.
  - Therefore, until a licensed external evaluation split (e.g., ASVspoof 2021 LA/PA/DF trial audio + ground-truth key) is uploaded by the researcher into `/evaluation`, large-scale corpus generalization remains **`NOT EVALUATED`**, and baseline published figures are never presented as measured application results.

---

## 5. Known Scientific & Generalization Limitations

1. **Domain Shift**: Models fine-tuned on ASVspoof 2021 PA can experience higher false-positive or false-negative rates on unseen commercial zero-shot TTS/VC architectures, non-English languages, regional accents, or heavily compressed telephony/social-media codecs.
2. **Channel & Acoustic Degradation**: High background noise ($\text{SNR} < 12\text{ dB}$), amplitude clipping, or short utterances ($< 1.5\text{ s}$) reduce reliability and trigger explicit `reliability_warnings` in the forensic report.
3. **Not Speaker Verification or Legal Proof**: A `likely_synthetic` or `likely_genuine` classification does not verify the identity of a speaker and does not prove or disprove malicious intent.
