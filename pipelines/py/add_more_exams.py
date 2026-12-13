"""Add 6 additional high-demand Kerala PSC exam syllabi (expanding 12 -> 18 exams)."""
from __future__ import annotations

import copy
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
EXAMS_DIR = ROOT / "content" / "exams"


def load_exam(exam_id: str) -> dict:
    return json.loads((EXAMS_DIR / f"{exam_id}.json").read_text(encoding="utf-8"))


def save_exam(exam: dict) -> None:
    path = EXAMS_DIR / f"{exam['exam_id']}.json"
    path.write_text(json.dumps(exam, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {path.name}")


def main() -> None:
    deg = load_exam("degree-prelims")
    p2 = load_exam("plus-two-prelims")
    sslc = load_exam("sslc-prelims-ldc")
    cpo = load_exam("police-cpo-fire-excise")

    new_exams = [
        {
            "base": deg,
            "exam_id": "sub-inspector-police",
            "title": {
                "en": "Sub Inspector of Police (SI) & Armed Police SI",
                "ml": "സബ് ഇൻസ്പെക്ടർ ഓഫ് പോലീസ് (SI) & ആംഡ് പോലീസ് SI",
            },
            "expected_pdf_filename": "sub-inspector-police-syllabus.pdf",
            "category_numbers": ["669/2024", "670/2024"],
        },
        {
            "base": cpo,
            "exam_id": "beat-forest-officer",
            "title": {
                "en": "Beat Forest Officer (BFO) — Kerala Forest Department",
                "ml": "ബീറ്റ് ഫോറസ്റ്റ് ഓഫീസർ (BFO) — കേരള വനം വകുപ്പ്",
            },
            "expected_pdf_filename": "beat-forest-officer-syllabus.pdf",
            "category_numbers": ["027/2025"],
        },
        {
            "base": p2,
            "exam_id": "civil-excise-officer",
            "title": {
                "en": "Civil Excise Officer (CEO) & Excise Inspector Trainee",
                "ml": "സിവിൽ എക്സൈസ് ഓഫീസർ (CEO) & എക്സൈസ് ഇൻസ്പെക്ടർ ട്രെയിനി",
            },
            "expected_pdf_filename": "civil-excise-officer-syllabus.pdf",
            "category_numbers": ["743/2024", "096/2026"],
        },
        {
            "base": deg,
            "exam_id": "company-corporation-board-assistant",
            "title": {
                "en": "Company / Corporation / Board Assistant (KSEB, KSFE, KSRTC)",
                "ml": "കമ്പനി / കോർപ്പറേഷൻ / ബോർഡ് അസിസ്റ്റന്റ് (KSEB, KSFE, KSRTC)",
            },
            "expected_pdf_filename": "company-board-assistant-syllabus.pdf",
            "category_numbers": ["576/2024", "101/2026"],
        },
        {
            "base": deg,
            "exam_id": "junior-cooperative-inspector",
            "title": {
                "en": "Junior Co-operative Inspector & Co-op Bank Secretary",
                "ml": "ജൂനിയർ കോ-ഓപ്പറേറ്റീവ് ഇൻസ്പെക്ടർ & സഹകരണ ബാങ്ക് സെക്രട്ടറി",
            },
            "expected_pdf_filename": "junior-cooperative-inspector-syllabus.pdf",
            "category_numbers": ["412/2025"],
        },
        {
            "base": sslc,
            "exam_id": "village-field-assistant",
            "title": {
                "en": "Village Field Assistant (VFA) & Village Extension Officer (VEO)",
                "ml": "വില്ലേജ് ഫീൽഡ് അസിസ്റ്റന്റ് (VFA) & വില്ലേജ് എക്സ്റ്റൻഷൻ ഓഫീസർ (VEO)",
            },
            "expected_pdf_filename": "village-field-assistant-syllabus.pdf",
            "category_numbers": ["094/2026", "512/2024"],
        },
    ]

    for spec in new_exams:
        doc = copy.deepcopy(spec["base"])
        doc["exam_id"] = spec["exam_id"]
        doc["title"] = spec["title"]
        doc["expected_pdf_filename"] = spec["expected_pdf_filename"]
        doc["category_numbers"] = spec["category_numbers"]
        # Prefix section_ids & unit_ids & line_ids cleanly so they are unique per exam
        prefix = spec["exam_id"].split("-")[0][:4] + "-" + spec["exam_id"].split("-")[-1][:3]
        for sec in doc.get("pattern", {}).get("sections", []):
            sec["section_id"] = f"{prefix}-{sec['section_id']}"
        for unit in doc.get("syllabus_units", []):
            unit["unit_id"] = f"{prefix}-{unit['unit_id']}"
            for line in unit.get("lines", []):
                line["syllabus_line_id"] = f"{prefix}-{line['syllabus_line_id']}"
        save_exam(doc)


if __name__ == "__main__":
    main()
