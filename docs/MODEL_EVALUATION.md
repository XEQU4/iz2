# Local model evaluation

This page defines a fixed evaluation set, a blinded human review and the rubric
for comparing local models that select explanation wording. The model never
writes text. It chooses, from prepared evidence-bound sentences, the section
variant for each finding, one or two narrative paragraphs (the first must be the
highest-ranked finding) and one or two follow-up checks covering those
paragraphs. The grammar check in [AI grounding](AI_GROUNDING.md) already
guarantees valid structure and evidence binding. This review measures what the
grammar cannot: whether the choices are useful to a reviewer.

## Evaluation set

`probe_model --freeze-set` evaluates every distinct saved graph state once
under the current rules, in memory, and writes the set to a new file under
`artifacts/`. States whose inputs hash identically count once. Graph snapshots
are immutable, but company checks (register, KGD lists, tax debt) are read as
saved at freeze time. Every later `--set` run first verifies each item's
input hash, so all models see exactly the same analyses. The set contains
evidence and must stay private.

Limits of the set:

- Items come from few groups (the first set has 100 items from 39 groups), and
  several items can be versions of one group. They are not independent samples.
- Shared addresses, phones and stored contract summaries dominate. Directors,
  common customers, register listings and KGD list entries are rare or absent,
  so the set says little about those findings.
- Many items have one scored finding. There the model only picks variants.

## Procedure

1. Freeze once: `probe_model --freeze-set artifacts/<folder>/set.json --limit 100`.
2. For each model, run with `AI_MODEL=<tag>`:
   `probe_model --set <set> --output <report> --texts <texts>`.
   The report holds counts and timing only; the texts hold the selected wording.
3. Build the blinded sheet:
   `python scripts/model_review_sheet.py sheet <texts...> --out artifacts/<folder>/review`.
   Identical selections for an item become one candidate.
4. Score `labels.csv` while reading `review.html`. Do not open `key.json` first.
5. Compute results: `python scripts/model_review_sheet.py score <labels.csv> <key.json>`.

## Rubric

Score each candidate on its own, in the context of the item's findings list
(titles and points are shown above the candidates). Leave a cell blank rather
than guess; blank cells are excluded and counted.

| Column | Scale | 2 / high | 1 / middle | 0 / low |
| --- | --- | --- | --- | --- |
| `focus` | 0–2 | The narrative covers what a reviewer most needs. A second paragraph is added when a second strong finding exists, or rightly omitted. | Acceptable, but misses a stronger second finding or adds a weak one. | The second paragraph distracts, for example zero-point context while a scored finding is left out. |
| `checks` | 0–2 | Checks are concrete and match the paragraphs. | Correct but generic or partly redundant. | Irrelevant to the paragraphs, or a repeat of them. |
| `readability` | 0–2 | The chosen variants read naturally together, with no repetition. | Some repetition or awkward joins. | Confusing as a whole. |
| `faithfulness_issue` | yes / blank | Mark `yes` if any sentence, in this context, overstates: it implies collusion, ownership or personal liability, or drops a needed qualifier such as a date or "unchecked is not clean". Name the sentence in `note`. The sentences are prepared, so a `yes` asks for a catalogue fix, not only a model change. | | |
| `overall` | 1–5 | 5: would publish as is. 4: minor issues. 3: usable with edits. 2: misleading emphasis. 1: unusable. | | |

## Reading the results

Report per model: the count of valid selections from the probe report, the
scored item count beside every mean, and the number of faithfulness issues. A
candidate chosen by several models is credited to each of them. Differences of a
few tenths over 100 dependent items are indicative, not significant. A model that
fails an item publishes the labelled template instead, so failures are reported
separately and never scored as zero.

## First run, 4 December 2026

Set: 100 items from 109 distinct graph states in 39 groups, rules
`review-rules-5.3`, prompt `evidence-presentation-5.7` (set SHA-256 `691dff47…`).
Each model ran on an RTX 4060 laptop GPU (8 GB) with `AI_TIMEOUT_SECONDS=180`.
Another application shared the GPU for part of the runs, so the durations are
indicative only. The selections do not depend on load (temperature 0).

| Model (digest) | Valid selections | First attempt | Repaired | Failures | Median / p90 duration |
| --- | --- | --- | --- | --- | --- |
| `qwen3:4b` (`359d7dd4…`) | 100 / 100 | 100 | 0 | none | 8.3 s / 10.2 s |
| `gemma3:4b` (`68ceab7e…`) | 96 / 100 | 85 | 11 | 3 `output_evidence_invalid`, 1 `provider_unavailable` | 13.1 s / 32.1 s |
| `qwen3:8b` (`500a1f06…`) | 100 / 100 | 96 | 4 | none | 15.4 s / 22.4 s |

The three models chose the same findings for the narrative paragraphs on 88 of the
96 items where all succeeded, but no item had identical wording from all three:
the differences are mostly in variant choice. Every item with more than one
finding got a second paragraph from `qwen3:4b` and `gemma3:4b` (74 of 77 from
`qwen3:8b`), and that paragraph was a zero-point finding (usually the stored
contract summary) in 72–75 cases, because most groups have one scored finding.
The blinded sheet has 271 candidates; human scores are pending, so no wording
quality claim is made yet.
