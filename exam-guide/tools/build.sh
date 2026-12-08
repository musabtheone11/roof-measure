#!/bin/bash
# Build the guide. Usage: tools/build.sh <label>   e.g. tools/build.sh R1  -> deliverables/Roofing Exam Guide R1.pdf/.txt
set -euo pipefail
cd "$(dirname "$0")/.."
L=${1:?label like R0 or R1}
python3 guide/practice_facts.py | tail -1
python3 guide/build3.py out/guide.pdf | tail -2
python3 guide/to_txt.py out/guide.txt
cp out/guide.pdf "deliverables/Roofing Exam Guide $L.pdf"
cp out/guide.txt "deliverables/Roofing Exam Guide $L.txt"
python3 -c "import pypdf;print('PAGES', len(pypdf.PdfReader('out/guide.pdf').pages))"
wc -l < out/guide.txt | sed 's/^/TXT_LINES /'
