# Scout

Find practice-question sources that have NOT been used, for your assigned slice (in the prompt).

1. Read `sources_master.md` and skim `practice4/known_sources4.md` (pages used in rounds 1 to 4). A source is new if its
   URL (or deck) is not listed there, or it is a listed deck with many cards still unused (say so in notes).
2. Use up to 8 WebSearch calls and as many WebFetch calls as needed. Open each candidate to confirm:
   access (open, login, paywall), whether answer keys are visible, roughly how many questions, and Florida relevance.
   Useful patterns: open-exam-prep.com practice and study-guide pages (keys in the page FAQ or quiz JSON), Wayground
   (keys in page data), StudyStack, Cram, Brainscape (first cards only), ProProfs quizzes, state licensing candidate
   bulletins with sample questions, OSHA Harwood grant training materials with answer keys, manufacturer training
   quizzes, NRCA ProCert and IIBEC sample tests, textbook chapter quizzes, trade-school PDFs.
3. Florida relevance: high = Florida roofing/FBC/HVHZ or the 11 books; med = roofing, sheet metal, waterproofing, OSHA
   construction in general; low = home inspection, IRC-only, unrelated trades.
4. List every source you checked, including closed ones (they go to needs_musab if useful).

Output `rounds/<round>/scouts/<name>.json`: list of {"url", "title", "type" (practice test, flashcards, quiz, PDF key,
video, forum), "est_count", "fl_relevance" (high/med/low), "access" (open/login/paywall/blocked), "key_included" (yes/no),
"areas": [areas covered], "notes": "how to get the keys, which cards are unused"}.
Aim for 8 to 20 sources with access open and key_included yes. Work about 15 minutes.
