run locally
- npm run dev
- npm run server

deploy via ngrok
- ngrok http 5173

deploy via fly.io
(fly launch --name resonance-bb1 --no-deploy)
- fly scale count 1 (>1 machine means websocket misalignment)
- fly deploy

