# Third-party notices

## Maia 3 chess model

This app includes the unmodified maia3_simplified.onnx model distributed by the original Chess Corner project. Its upstream provenance is CSSLab/maia-platform-frontend at commit a6e52f5c811ee18863cb2f0e81f2433a5b9905de, public/maia3/maia3_simplified.onnx. The model SHA-256 is 405bf76c15727dad8728b352c06a8f3c1b80fb2760e8d666b32485c63d75b856.

Maia 3 project and weights terms: GNU Affero General Public License version 3 (AGPL-3.0). The full license is in licenses/maia3/AGPL-3.0.txt. The ONNX conversion source repository GPL-3.0 notice is preserved separately in licenses/maia3/PLATFORM-GPL-3.0.txt. Upstream project: https://github.com/CSSLab/maia3 . Upstream model card: https://huggingface.co/UofTCSSLab/Maia3-5M . The ONNX conversion provenance is documented in licenses/maia3/UPSTREAM-MODEL-NOTICE.txt.

This project runs the model locally on device. The model terms are recorded separately from the other dependencies; this notice does not grant additional rights in the model or relicense it. The adapted model-input/move-selection implementation in maia-policy.ts is marked with its source and changes. Whether distributing a combined app triggers additional obligations depends on the circumstances; review the full AGPL-3.0 terms before redistribution.

## ONNX Runtime Web

The bundled ONNX Runtime WebAssembly runtime is from onnxruntime-web 1.24.3 in the original Chess Corner project. It is distributed under the MIT License; the license is included in licenses/maia3/ONNX-Runtime-LICENSE.txt. Upstream: https://github.com/microsoft/onnxruntime .

## chess.js

chess.js 1.4.0 is distributed under BSD-2-Clause; its license is included in licenses/chess.js-LICENSE.txt and at https://github.com/jhlywa/chess.js/tree/v1.4.0 .