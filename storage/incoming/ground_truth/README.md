# Manual Ground-Truth Reference Folder

Place hand-corrected ground-truth UTF-8 text files here for the Pre-M3 OCR accuracy spike.

## Naming Convention
For any PDF in `storage/incoming/textbooks/` or `storage/incoming/papers/`, name each page's ground-truth file:

- `<pdf-stem>_page_<n>.txt` (e.g., `scert-kl-std10-social-part1-ml_page_1.txt`)
- Optional proper-nouns list for separate proper-noun accuracy tracking:
  `<pdf-stem>_page_<n>_nouns.json` (JSON array of strings, e.g. `["ശ്രീനാരായണ ഗുരു", "അരുവിപ്പുറം"]`)

## Workflow
1. Drop your PDFs into `storage/incoming/textbooks/` and `storage/incoming/papers/`.
2. Run `npm run ocr:spike` — any page without a matching file in `storage/incoming/ground_truth/` reports `"no ground truth"` (no score is computed) and writes a draft OCR text file to `storage/incoming/ground_truth/_drafts/<pdf-stem>_page_<n>.txt` for faster hand-correction.
3. Open each `_drafts/...txt`, fix any OCR mistakes to match the PDF page verbatim, and save the corrected file into `storage/incoming/ground_truth/<pdf-stem>_page_<n>.txt`.
4. Re-run `npm run ocr:spike` to measure exact CER, WER, digits/option-label (A-D) error rate, and proper-noun accuracy.
