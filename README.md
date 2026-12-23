# Cebu City Health Department workspace

Next.js department inventory and applicant management backed by Supabase Auth and PostgreSQL. Configure the database, Auth redirect URLs and environment variables before opening the dashboard. Staff registration uses server-only `REGISTRATION_SECRET_KEY` and `SUPABASE_SECRET_KEY`. The staff endpoint creates confirmed accounts after checking the department key. Staff sign in immediately using email and password.

See [Supabase setup, SQL reference and release checklist](docs/SUPABASE_SQL.md). Run `npm ci` and `npm run dev` after configuring the project. Run `npm run test:db` for the PostgreSQL integration suite. Browser data from earlier demonstrations stays on its original workstation.

### Scan Form workstation setup

Open **Register New Applicant → Scan Form** to select a scanner or upload one applicant’s form as JPG, JPEG, or PNG. Recognition fills readable fields in the current draft. Check spelling, the selected gender, and the birthdate before choosing **Register applicant**. The workflow accepts up to 20 MB per image.

- **Image uploads** use local Ollama when available, with browser handwriting recognition as a fallback. The bundled English PP-OCRv5 model reads individual cells using ONNX Runtime Web. Keep the ruled table upright and all borders visible. Blank or uncertain checkboxes and invalid phone numbers or dates are omitted. Review every extracted value against the original, especially names and digits. Model and dictionary attribution: [PaddleOCR ONNX conversion](https://huggingface.co/monkt/paddleocr-onnx/tree/2642e188dee4f840ba5a52a18d0f9365f116f610/english).
- **Optional whole-document recognition** uses local Ollama at `http://127.0.0.1:11434`. Install Ollama, run `ollama pull qwen2.5vl:3b`, and start Ollama with the application's exact origin in `OLLAMA_ORIGINS`. The browser sends the image to Ollama's structured vision API. Images are held in memory for the scan. An ambiguous checkbox, unreadable date or unmatched barangay should be reviewed manually. [Ollama vision](https://docs.ollama.com/capabilities/vision) · [Structured outputs](https://docs.ollama.com/capabilities/structured-outputs)
- **Direct scanner acquisition** uses the included Windows WIA bridge. With one available scanner, opening Scan Form scans one physical page and passes its image to OCR. With multiple scanners, choose a device and click Start scan. See [Windows scanner setup, security, and troubleshooting](workstation/scanner/README.md).
