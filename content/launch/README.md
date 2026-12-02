# Launch content in review

The bank contains 40 original draft items across quantitative aptitude, English, and analytical reasoning. Both 25-minute mocks use 20 distinct questions. The same items become eligible for topic practice after their question revisions are published.

| Content | Quantitative aptitude | English | Analytical reasoning | Total |
| --- | ---: | ---: | ---: | ---: |
| Mock 1 | 7 | 7 | 6 | 20 |
| Mock 2 | 7 | 7 | 6 | 20 |
| Topic-practice bank | 14 | 14 | 12 | 40 |

`questions.csv` uses the dashboard import format. The `rows` arrays in `mocks.json` specify the ordered question positions, starting at 1 after the CSV header.

Use the local staging command to submit all 40 questions and the two mock revisions for review in one transaction. Review the wording, distractors, marked answers, and explanations before approving the questions. Publish the checked question revisions before publishing the checked mock revisions. [Local setup and staging](../../docs/PROJECT.md)
