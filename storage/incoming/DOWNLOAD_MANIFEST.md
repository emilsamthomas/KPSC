# Official PDF Download Manifest & Naming Standard

Place downloaded official PDFs in `storage/incoming/<category>/` using the **exact filenames** below so automated M2, Pre-M3 OCR Spike, M3, and M4 pipelines detect them deterministically.

---

## 1. Minimum Files Needed First (For Pre-M3 OCR Spike)

To run the Pre-M3 OCR accuracy spike (5 SCERT pages + 1 KPSC past question paper), place these two files first:

| Folder | Expected Filename | Official Source | Purpose |
| :--- | :--- | :--- | :--- |
| `textbooks/` | `scert-kl-std10-social1-part1-ml.pdf` | SCERT Kerala / Samagra (`samagra.kite.kerala.gov.in`) | Test Malayalam + mixed-script textbook OCR on 5 pages |
| `papers/` | `ldc-prelims_2024_sample.pdf` | Kerala PSC (`keralapsc.gov.in` -> Previous Question Papers) | Test bilingual/Malayalam KPSC question paper OCR & layout parsing |

*(If you pick a different year/QP code for the sample paper, naming it `<exam-slug>_<year>_<qp-code>.pdf` is also supported; rename or match the key filename below.)*

---

## 2. KPSC Official Syllabi -> `storage/incoming/syllabi/`

Download from `keralapsc.gov.in` -> *Downloads -> Syllabus*:

| Expected Filename | Exam / Level Covered |
| :--- | :--- |
| `sslc-prelims-ldc-syllabus.pdf` | 10th Level Preliminary & LDC |
| `sslc-lgs-syllabus.pdf` | Last Grade Servants (LGS) |
| `plus-two-prelims-syllabus.pdf` | Plus Two (12th) Level Preliminary |
| `degree-prelims-syllabus.pdf` | Degree Level Preliminary |
| `secretariat-assistant-mains-syllabus.pdf` | Secretariat Assistant / Degree Level Mains |
| `cpo-fire-excise-syllabus.pdf` | Civil Police Officer / Fire & Rescue Officer / Civil Excise Officer |
| `lp-up-teacher-syllabus.pdf` | LP / UP School Teacher |
| `hsa-social-science-syllabus.pdf` | High School Teacher (HSA) Social Science (or target HSA subject) |
| `university-board-assistant-syllabus.pdf` | University Assistant / Company / Corporation / Board Assistant |
| `kas-prelims-mains-syllabus.pdf` | Kerala Administrative Service (KAS Prelims & Mains) |
| `technical-overseer-syllabus.pdf` | Representative Technical Post (e.g., Overseer / Junior Engineer) |
| `departmental-account-test-syllabus.pdf` | Departmental Tests (Account Test / KSR / KTC) |

---

## 3. Textbooks & Official Reference Sets -> `storage/incoming/textbooks/`

Download from SCERT Samagra (`samagra.kite.kerala.gov.in`), NCERT (`ncert.nic.in/textbook.php`), and Kerala State Planning Board (`spb.kerala.gov.in`):

| Expected Filename | Book / Reference | Medium |
| :--- | :--- | :--- |
| `scert-kl-std10-social1-part1-ml.pdf` | SCERT Kerala Std 10 Social Science I Part 1 | `ml` |
| `scert-kl-std10-social1-part2-ml.pdf` | SCERT Kerala Std 10 Social Science I Part 2 | `ml` |
| `scert-kl-std10-social2-part1-ml.pdf` | SCERT Kerala Std 10 Social Science II Part 1 | `ml` |
| `scert-kl-std10-social2-part2-ml.pdf` | SCERT Kerala Std 10 Social Science II Part 2 | `ml` |
| `scert-kl-std10-social1-part1-en.pdf` | SCERT Kerala Std 10 Social Science I Part 1 | `en` |
| `scert-kl-std10-social1-part2-en.pdf` | SCERT Kerala Std 10 Social Science I Part 2 | `en` |
| `scert-kl-std10-social2-part1-en.pdf` | SCERT Kerala Std 10 Social Science II Part 1 | `en` |
| `scert-kl-std10-social2-part2-en.pdf` | SCERT Kerala Std 10 Social Science II Part 2 | `en` |
| `scert-kl-std10-physics-part1-ml.pdf` | SCERT Kerala Std 10 Physics Part 1 | `ml` |
| `scert-kl-std10-physics-part2-ml.pdf` | SCERT Kerala Std 10 Physics Part 2 | `ml` |
| `scert-kl-std10-chemistry-part1-ml.pdf` | SCERT Kerala Std 10 Chemistry Part 1 | `ml` |
| `scert-kl-std10-chemistry-part2-ml.pdf` | SCERT Kerala Std 10 Chemistry Part 2 | `ml` |
| `scert-kl-std10-biology-part1-ml.pdf` | SCERT Kerala Std 10 Biology Part 1 | `ml` |
| `scert-kl-std10-biology-part2-ml.pdf` | SCERT Kerala Std 10 Biology Part 2 | `ml` |
| `scert-kl-std10-maths-part1-ml.pdf` | SCERT Kerala Std 10 Mathematics Part 1 | `ml` |
| `scert-kl-std10-maths-part2-ml.pdf` | SCERT Kerala Std 10 Mathematics Part 2 | `ml` |
| `scert-kl-std9-social1-part1-ml.pdf` | SCERT Kerala Std 9 Social Science I Part 1 | `ml` |
| `scert-kl-std9-social1-part2-ml.pdf` | SCERT Kerala Std 9 Social Science I Part 2 | `ml` |
| `scert-kl-std9-social2-part1-ml.pdf` | SCERT Kerala Std 9 Social Science II Part 1 | `ml` |
| `scert-kl-std9-social2-part2-ml.pdf` | SCERT Kerala Std 9 Social Science II Part 2 | `ml` |
| `scert-kl-std8-social-part1-ml.pdf` | SCERT Kerala Std 8 Social Science Part 1 | `ml` |
| `scert-kl-std8-social-part2-ml.pdf` | SCERT Kerala Std 8 Social Science Part 2 | `ml` |
| `scert-kl-std10-malayalam-at-ml.pdf` | SCERT Kerala Std 10 Kerala Padavali (Malayalam) | `ml` |
| `ncert-class11-indian-constitution-en.pdf` | NCERT Class 11 *Indian Constitution at Work* | `en` |
| `ncert-class12-themes-history-3-en.pdf` | NCERT Class 12 *Themes in Indian History Part III* | `en` |
| `kerala-economic-review-latest-en.pdf` | Kerala State Planning Board — *Economic Review* (latest) | `en` |
| `constitution-of-india-indiacode-en.pdf` | India Code — *The Constitution of India* (official text) | `en` |

---

## 4. Past Question Papers & Dual Answer Keys -> `storage/incoming/papers/` & `keys/`

Download from `keralapsc.gov.in` -> *Downloads -> Previous Question Papers* and *Answer Keys*:

**Filename Convention:**
- Question Paper (`papers/`): `<exam-slug>_<year>_<qp-code>.pdf` (example: `ldc-prelims_2024_045-2024.pdf`)
- Provisional Key (`keys/`): `<exam-slug>_<year>_<qp-code>_provisional.pdf`
- Final Key (`keys/`): `<exam-slug>_<year>_<qp-code>_final.pdf`

**Initial Starter Papers & Keys Requested for M4:**

| Exam | Paper (`papers/`) | Provisional Key (`keys/`) | Final Key (`keys/`) |
| :--- | :--- | :--- | :--- |
| LDC / 10th Prelims | `ldc-prelims_2024_sample.pdf` | `ldc-prelims_2024_sample_provisional.pdf` | `ldc-prelims_2024_sample_final.pdf` |
| LGS | `lgs_2024_sample.pdf` | `lgs_2024_sample_provisional.pdf` | `lgs_2024_sample_final.pdf` |
| Plus Two Prelims | `plus-two-prelims_2024_sample.pdf` | `plus-two-prelims_2024_sample_provisional.pdf` | `plus-two-prelims_2024_sample_final.pdf` |
| Degree Prelims | `degree-prelims_2023_sample.pdf` | `degree-prelims_2023_sample_provisional.pdf` | `degree-prelims_2023_sample_final.pdf` |
| Secretariat Assistant | `secretariat-assistant_2023_sample.pdf` | `secretariat-assistant_2023_sample_provisional.pdf` | `secretariat-assistant_2023_sample_final.pdf` |
| CPO / Uniformed | `cpo_2023_sample.pdf` | `cpo_2023_sample_provisional.pdf` | `cpo_2023_sample_final.pdf` |
| LP / UP Teacher | `lp-up-teacher_2024_sample.pdf` | `lp-up-teacher_2024_sample_provisional.pdf` | `lp-up-teacher_2024_sample_final.pdf` |

*(You may replace `sample` with the exact official QP code, e.g., `123-2024`, as long as the paper, provisional key, and final key share the identical prefix `<exam-slug>_<year>_<qp-code>`.)*
