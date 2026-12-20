<!-- Fact sheet for the java-marking-system mini demo. Written by Codex (read-only) from the public repo at github.com/Anish25012, then checked by Claude on 2026-12-20: every UI string, status, number and file name the demo will show was compared with the cited source lines. Line numbers refer to the repo as of that date. -->

# Java Marking System — demo fact sheet

## 1. What the demo should show

Keep a **DEMO** badge visible throughout the animation. Use a fictional submission and simulated results.

**Step 1 — Submit a ZIP**

- Place exactly one lowercase `.zip` file in `"comp6000 submission/src"`. (src/main/java/compilation.java:15-17,51-66)
- The Java source files must share the same parent folder inside the ZIP. Loose Java files at the archive root or Java files split across folders are rejected. (src/main/java/compilation.java:75-95,112-116)
- The submitted code must implement the specific text adventure assignment, including classes such as `"Game"`, `"Room"`, `"Character"`, `"Item"`, `"Direction"` and `"Parser"`. (README.md:19-20; harness/projectTesting.java:111-118,1692-1694)

**Step 2 — Validate and extract**

The tool checks the ZIP count and internal structure, prompts for the student's login, extracts the archive and writes the login and extraction directory into `"login.txt"`. (src/main/java/compilation.java:41-110)

**Step 3 — Run the marking tests**

Run `"projectTesting"` separately alongside the extracted coursework. The JUnit tests cover these categories, listed in source order. (README.md:9-11,30)

| Category | What it checks | Source |
|---|---|---|
| Goal | Reaching the destination and finishing | harness/projectTesting.java:202-428 |
| Time | Completing the game within the step limit | harness/projectTesting.java:430-635 |
| Look | Room descriptions and the look command | harness/projectTesting.java:637-752 |
| Items | Flour, sugar and egg descriptions | harness/projectTesting.java:754-857 |
| Characters | Taking items from characters | harness/projectTesting.java:859-1027 |
| Rooms | Characters and item availability | harness/projectTesting.java:1029-1339 |
| Take | Taking available and unavailable items | harness/projectTesting.java:1341-1499 |
| Cook | Cooking requirements and command availability | harness/projectTesting.java:1501-1717 |

Successful scored tests earn points. Failed assertions write feedback into `"report.txt"`. (harness/projectTesting.java:119-121,214-246)

**Step 4 — Generate the feedback PDF**

After testing, the tool generates the PDF first, followed by the spreadsheet. The PDF contains a bold heading, recorded feedback lines containing `"Test"`, the final mark and the successful-test count. (harness/projectTesting.java:192-196,1764-1791)

**Step 5 — Save the spreadsheet**

The tool creates or opens `"studentMarks.xlsx"`, finds the student's login and updates their existing row or creates a new one. (harness/projectTesting.java:1820-1877)

## 2. Exact strings worth showing

| Where | Exact wording | Source |
|---|---|---|
| Login prompt | `"please enter students login"` | src/main/java/compilation.java:98 |
| Extraction | `"files are successfully extracted"` | src/main/java/compilation.java:103 |
| Invalid ZIP count | `"Too many zip folders, please just provide one"` | src/main/java/compilation.java:59 |
| Invalid structure | `"multiple java files/folders detected in submission, please check format"` | src/main/java/compilation.java:85 |
| PDF saved | `"PDF file saved successfully at: "` followed by path | harness/projectTesting.java:1750 |
| PDF heading | `"Feedback for COMP5200"` | harness/projectTesting.java:1769 |
| Example feedback | `"Test failed: 'cook' should be an option for the user, marks deducted -2"` | harness/projectTesting.java:1704 |
| PDF mark | `"The final mark is "` followed by mark | harness/projectTesting.java:1790 |
| PDF count | `"/31 tests were successful"` following count | harness/projectTesting.java:1791 |
| Worksheet | `"student data"` | harness/projectTesting.java:1831-1834 |

**Spreadsheet columns, in order**

`"Login"` · `"Marks"` · `"GoalTest"` · `"TimeTest"` · `"LookTest"` · `"ItemTest"` · `"CharTest"` · `"RoomTest"` · `"TakeTest"` · `"CookTest"` (harness/projectTesting.java:1840-1849)

## 3. Numbers or limits the demo could mention

- **100 marks available.** The eight category scores are summed and rounded to the nearest whole mark. (README.md:5; harness/projectTesting.java:182-184)
- **Category maximums**, in spreadsheet order, are 10, 15, 10, 10, 15, 15, 15 and 10. Individual spreadsheet category scores are rounded separately. (harness/projectTesting.java:1892-1901)
- **37 JUnit tests, 31 scored tests.** Six additional assertions do not increment the scoring counters. The PDF explicitly uses 31 as its denominator. (harness/projectTesting.java:209-1717,1036-1103,1791)
- **12 steps** is a game completion limit tested by the marking harness. (harness/projectTesting.java:438-571)
- **README timing claim:** `"Each submission takes under a minute."` (README.md:5)
- **PDF heading:** 24-point bold Helvetica. (harness/projectTesting.java:1766-1769)

## 4. Not supported / do not claim

- **Automatic compilation or a single-click pipeline.** The class named `"compilation"` performs validation and extraction. The marking harness is run separately. (src/main/java/compilation.java:30-129; README.md:30)
- **A graphical upload interface, live progress bar or animated test dashboard.** These would be portfolio visualisations of the console-based workflow. (src/main/java/compilation.java:97-110; harness/projectTesting.java:192-196)
- **JAR submissions.** An error mentions JARs, but detection only accepts `.zip`. (src/main/java/compilation.java:51-65)
- **Guaranteed rejection of archives without Java files.** The counter increments for every archive entry. (src/main/java/compilation.java:75-95)
- **A PDF containing category breakdowns, grades or personalised recommendations.** Its implemented contents are limited to the heading, feedback lines, mark and test count. (harness/projectTesting.java:1766-1791)
- **Guaranteed marking time.** Under a minute is a README claim, not a benchmark verified during this read-only review. (README.md:5)

## 5. Suggested made-up sample data

**Input:** `"submission.zip"` with a `"game/"` folder containing the assignment source files. Login `"demo042"`. (src/test/java/CompilationTest.java:76-83; harness/projectTesting.java:111-118)

**Scenario:** Every scored check passes except the cooking command availability check, worth two marks. (harness/projectTesting.java:1685-1714)

**Generated file:** `"PDF/demo042.pdf"` (harness/projectTesting.java:1733-1743)

Suggested PDF preview, using the exact output templates. (harness/projectTesting.java:1704,1766-1791)

> **Feedback for COMP5200**
>
> Test failed: 'cook' should be an option for the user, marks deducted -2
>
> The final mark is 98
>
> 30/31 tests were successful

**Matching spreadsheet row**, in the column order above. (harness/projectTesting.java:1887-1901)

`demo042 | 98 | 10/10 | 15/15 | 10/10 | 10/10 | 15/15 | 15/15 | 15/15 | 8/10`

The sample results are calculated from the source code. No project execution, file modifications or network access were used.