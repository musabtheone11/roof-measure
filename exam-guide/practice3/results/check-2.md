# check-2 results (round 3, new 85-page guide)

- Took: forms/check-2-questions.json, 80 questions the old sheet missed. I answered all 80 from guide.txt with grep, wrote check-2.answers.json first, then graded against check-2-KEY.json.
- n = 80, correct = 80, score = 100%.
- Basis: 78 sheet, 0 reasoned, 2 guess. Both guesses happened to be right.
- Gaps still in the guide (the guide says nothing on these, so they were guesses):
  - C2-05: IRC R406.1. Where waterproofing is not required, below-grade foundation walls must be dampproofed from the top of the footing to finished grade.
  - C2-08: SWRI minimum sealant joint width is 1/4 in. The guide only mentions backer rod for "joints wider than 1/4 in".
- Findability: 76 of the 78 sheet answers are word-for-word practice lines, so one grep on a key phrase found each one. C2-11 ("All of the choices") makes more sense paired with ch 5 Insulation, which lists the benefits: less thermal bridging, less condensation, better fit. C2-64 sits in ch 9 SPF basics.
- Disputed keys: none. One note: ch 16 Min/max says the maximum typical wood truss span is 200 ft (Walker's), but ch 16 Framing lists truss types only up to 85 ft. Worth one line in the guide explaining the difference.
