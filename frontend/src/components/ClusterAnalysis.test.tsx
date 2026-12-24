import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { ReviewPriority, SavedExplanation, splitLead } from "./ClusterAnalysis";
import { setLanguage } from "../i18n";
import type {
  AnalysisSnapshot,
  Explanation,
  ExplanationDocument,
} from "../lib/types";

const document: ExplanationDocument = {
  version: "readable-explanation-5.2",
  summary: "Generic saved summary.",
  findings: [
    {
      finding_id: "f-director",
      title: "Shared director",
      fact: "Two companies list the same verified director.",
      details: ["Source address: Алматы, Достық 12"],
      meaning: "Generic prepared meaning.",
      companies: [{ id: 1, name: "Synthetic Riverstone", bin: "000000000001" }],
      additional_companies: 0,
      notes: ["Recorded dates must be checked."],
    },
  ],
  additional_findings: 0,
  checks: ["Generic saved check."],
  coverage: ["No successful current arrears checks are saved."],
  score: {
    value: 91,
    items: [{ finding_id: "f-director", label: "Shared director", points: 71 }],
    meaning: "Prepared rule interpretation.",
  },
  conclusion: "Generic saved conclusion.",
};
const explanation: Explanation = {
  id: 4,
  analysis_id: 2,
  text: "Original immutable text.\n\nOriginal second paragraph.",
  language: "en",
  provider: "template",
  model: "",
  prompt_version: "5.1",
  status: "ready",
  created_at: "2026-10-08T07:00:00Z",
  document: null,
};
const analysis: AnalysisSnapshot = {
  id: 2,
  version: 2,
  graph_snapshot_id: 2,
  graph_version: 2,
  analysis_hash: "a".repeat(64),
  rules_version: "review-rules-5.0",
  as_of: "2026-10-08",
  created_at: "2026-10-08T07:00:00Z",
  findings: [
    {
      id: "f-director",
      code: "shared_director",
      rule_version: "review-rules-5.0",
      company_ids: [1, 2],
      evidence: [],
      statements: ["Saved verified shared director."],
      candidate_contribution: 25,
      contribution: 25,
      dimension: "relationship",
      limitations: [],
    },
  ],
  limitations: [],
  metrics: {
    review_priority: 27,
    relationship_priority: 27,
    financial_priority: 0,
    link_strength: 95,
    behavioural_risk: null,
    behavioural_status: "not_assessable",
    company_count: 2,
    fresh_arrears_checks: 0,
    unknown_current_arrears: 2,
    retained_recent_arrears_results: 0,
    companies_with_fresh_arrears: [],
    score_interpretation: "uncalibrated_review_priority",
    stored_contract_count: 0,
    stored_contract_amount: "0.00",
    shared_customer_count: 0,
    score_categories: { director: 25, contacts: 2 },
    score_breakdown: [{ finding_id: "f-director", points: 25 }],
  },
};
afterEach(() => {
  cleanup();
  setLanguage("en");
  vi.unstubAllGlobals();
});
const show = (value: Explanation) =>
  render(
    <MemoryRouter>
      <SavedExplanation explanation={value} />
    </MemoryRouter>,
  );

const openDetails = (container: HTMLElement) =>
  container
    .querySelectorAll("details")
    .forEach((details) => details.setAttribute("open", ""));

describe("saved explanation presentation", () => {
  it("shortens a saved text only at the end of a sentence", () => {
    expect(splitLead("Check the dates. Then compare tenders.")).toEqual([
      "Check the dates.",
      "Then compare tenders.",
    ]);
    // Initials, abbreviations and names in quotes do not end a sentence.
    for (const text of [
      "Записи ТОО «Спец. Монтаж» и ИП И. Иванов совпадают",
      'Адрес г. Алматы у ТОО "Фирма. Два" один',
    ])
      expect(splitLead(text)).toEqual([text, ""]);
  });

  it("puts each saved check beside the reason that it cites and marks its strength", () => {
    const { container } = render(
      <MemoryRouter>
        <SavedExplanation
          analysis={analysis}
          explanation={{
            ...explanation,
            provider: "ollama",
            model: "qwen3:4b",
            document: {
              ...document,
              narrative: {
                paragraphs: [
                  { text: "One director.", finding_ids: ["f-director"] },
                ],
                checks: [
                  {
                    text: "Confirm the dates. Then compare tenders.",
                    finding_ids: ["f-director"],
                  },
                  { text: "Ask for the register.", finding_ids: [] },
                ],
              },
            },
          }}
        />
      </MemoryRouter>,
    );
    const reason = container.querySelector(".reason")!;
    expect(reason).toHaveTextContent("Shared director");
    expect(reason).toHaveTextContent("Strong evidence");
    expect(reason).toHaveTextContent("All companies of the group");
    expect(screen.getByText("Confirm the dates.")).toBeVisible();
    expect(screen.getByText("Then compare tenders.")).not.toBeVisible();
    expect(screen.getByText("Ask for the register.")).toBeVisible();
  });

  it("localizes controls while preserving immutable model prose, source names and open evidence", () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const original = structuredClone(document);
    const { container } = show({ ...explanation, document });
    openDetails(container);
    act(() => setLanguage("ru"));
    expect(
      screen.getByRole("heading", { name: "Почему компании связаны" }),
    ).toBeVisible();
    expect(screen.getByText("Доступно только на английском")).toBeVisible();
    expect(screen.getByText("Generic saved summary.")).toBeVisible();
    expect(
      screen.getByText("Two companies list the same verified director."),
    ).toBeVisible();
    expect(screen.getByText("Source address: Алматы, Достық 12")).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Synthetic Riverstone" }),
    ).toBeVisible();
    expect(document).toEqual(original);
    expect(fetcher).not.toHaveBeenCalled();
    act(() => setLanguage("en"));
    expect(
      screen.getByRole("heading", { name: "Why these companies are linked" }),
    ).toBeVisible();
    expect(
      screen.queryByText("Available only in English"),
    ).not.toBeInTheDocument();
    // An English-only saved text keeps its note in Kazakh too.
    act(() => setLanguage("kk"));
    expect(screen.getByText("Тек ағылшын тілінде қолжетімді")).toBeVisible();
    expect(screen.getByText("Generic saved summary.")).toBeVisible();
  });
  it("shows the saved Russian rendering of the same choice in the Russian interface", () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const english = {
      ...document,
      language: "en",
      grounding_policy: "prepared-claims-1",
      narrative: {
        paragraphs: [
          {
            text: "2 companies share a director. This does not establish common control.",
            finding_ids: ["f-director"],
          },
        ],
        checks: [
          { text: "Confirm the role dates.", finding_ids: ["f-director"] },
        ],
      },
    };
    const russian = {
      ...english,
      language: "ru",
      summary: "Сохранённое резюме на русском.",
      narrative: {
        paragraphs: [
          {
            text: "У 2 компаний общий руководитель. Это не устанавливает общий контроль.",
            finding_ids: ["f-director"],
          },
        ],
        checks: [
          { text: "Подтвердите даты роли.", finding_ids: ["f-director"] },
        ],
      },
    };
    const saved = {
      ...explanation,
      provider: "ollama",
      model: "qwen3:4b",
      document: english,
      translations: { ru: russian },
    };
    const original = structuredClone(saved);
    show(saved);
    expect(
      screen.getByText(english.narrative.paragraphs[0].text),
    ).toBeInTheDocument();
    expect(screen.getByText("EN")).toBeInTheDocument();
    act(() => setLanguage("ru"));
    expect(
      screen.getByText(russian.narrative.paragraphs[0].text),
    ).toBeInTheDocument();
    expect(screen.getByText(russian.narrative.checks[0].text)).toBeVisible();
    expect(
      screen.queryByText(english.narrative.paragraphs[0].text),
    ).not.toBeInTheDocument();
    expect(screen.getByText("RU")).toBeInTheDocument();
    expect(
      screen.queryByText("Доступно только на английском"),
    ).not.toBeInTheDocument();
    // Kazakh: the saved Russian rendering, labelled; never the English one.
    act(() => setLanguage("kk"));
    expect(
      screen.getByText(russian.narrative.paragraphs[0].text),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(english.narrative.paragraphs[0].text),
    ).not.toBeInTheDocument();
    expect(screen.getByText("RU")).toBeInTheDocument();
    expect(screen.getByText("Түсіндірме орыс тілінде")).toBeVisible();
    act(() => setLanguage("en"));
    expect(
      screen.getByText(english.narrative.paragraphs[0].text),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Түсіндірме орыс тілінде"),
    ).not.toBeInTheDocument();
    expect(saved).toEqual(original);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("identifies a rejected model answer as a saved template fallback", () => {
    show({
      ...explanation,
      provider: "ollama",
      model: "qwen3:4b",
      status: "fallback",
      document,
    });
    expect(screen.getByText(/Template \(model unavailable\)/)).toBeVisible();
    expect(screen.getByText(/No AI result was accepted/)).toBeInTheDocument();
    expect(
      screen.queryByText("Saved model-assisted summary"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("AI-written from saved facts"),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Generic saved summary.")).toBeVisible();
  });

  it("labels who composed the saved text beside its heading", () => {
    show({ ...explanation, provider: "ollama", model: "qwen3:4b", document });
    expect(screen.getByText(/Composed by model qwen3:4b/)).toBeVisible();
    expect(
      screen.queryByText(/Template \(model unavailable\)/),
    ).not.toBeInTheDocument();
    cleanup();
    show({
      ...explanation,
      provider: "ollama",
      model: "qwen3:4b",
      status: "fallback",
      document,
    });
    expect(screen.getByText(/Template \(model unavailable\)/)).toBeVisible();
    expect(screen.queryByText(/Composed by model/)).not.toBeInTheDocument();
    cleanup();
    act(() => setLanguage("ru"));
    show({ ...explanation, document });
    expect(screen.getByText(/Шаблон \(модель недоступна\)/)).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Почему компании связаны" }),
    ).toBeVisible();
  });

  it("preserves original legacy paragraphs without requesting generation", () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    show(explanation);
    expect(screen.getByText("Original immutable text.")).toBeVisible();
    expect(screen.getByText("Original second paragraph.")).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Why these companies are linked" }),
    ).toBeVisible();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("keeps existing structured documents readable with prepared summary and checks", () => {
    const { container } = show({ ...explanation, document });
    expect(screen.getByText("Generic saved summary.")).toBeVisible();
    expect(screen.getByText("Generic saved check.")).toBeVisible();
    expect(
      screen.getByText("Two companies list the same verified director."),
    ).not.toBeVisible();
    openDetails(container);
    expect(
      screen.getByText("Two companies list the same verified director."),
    ).toBeVisible();
    expect(screen.getByText("Source address: Алматы, Достық 12")).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Synthetic Riverstone" }),
    ).toHaveAttribute("href", "/companies/1");
  });

  it("uses saved narrative and follow-up checks without repeating generic summary, and opens cited facts", () => {
    const narrative = {
      paragraphs: [
        {
          text: "Synthetic Riverstone shares a verified director with another company; check who makes their bidding decisions.",
          finding_ids: ["f-director", "unknown-id"],
        },
      ],
      checks: [
        {
          text: "Compare the recorded director dates with the tenders under review.",
          finding_ids: ["f-director"],
        },
      ],
    };
    const { container } = show({
      ...explanation,
      provider: "ollama",
      model: "qwen3:4b",
      document: { ...document, narrative },
    });
    expect(
      screen.getByRole("heading", { name: "Why these companies are linked" }),
    ).toBeVisible();
    expect(screen.getByText(narrative.paragraphs[0].text)).toBeInTheDocument();
    expect(
      screen.getByText(/This saved AI text uses an earlier generation method/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/uses an earlier generation method/),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/AI selected and ordered prepared statements/),
    ).not.toBeInTheDocument();
    expect(screen.getByText(narrative.checks[0].text)).toBeVisible();
    expect(
      screen.queryByText("Generic saved summary."),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Generic saved check.")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Generic saved conclusion."),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Generic prepared meaning.")).not.toBeVisible();
    openDetails(container);
    expect(screen.getByText(narrative.paragraphs[0].text)).toBeVisible();
    expect(
      screen.getByText("Two companies list the same verified director."),
    ).toBeVisible();
    expect(screen.queryByText("unknown-id")).not.toBeInTheDocument();
    expect(screen.getAllByText("ollama · qwen3:4b")[0]).toBeVisible();
  });

  it("labels the saved grounding policy without rewriting content or requesting generation in either language", () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const grounded = {
      ...document,
      version: "readable-explanation-5.3",
      grounding_policy: "prepared-claims-1",
      narrative: {
        paragraphs: [
          {
            text: "Two companies share the recorded director. Their bidding decisions need a separate check.",
            finding_ids: ["f-director"],
          },
        ],
        checks: [
          {
            text: "Confirm the director's recorded role and dates.",
            finding_ids: ["f-director"],
          },
        ],
      },
    };
    const original = structuredClone(grounded);
    const { container } = show({
      ...explanation,
      provider: "ollama",
      model: "synthetic-model",
      document: grounded,
    });
    expect(
      screen.getByRole("heading", { name: "Why these companies are linked" }),
    ).toBeVisible();
    expect(
      screen.getByText(/Their wording comes from saved facts and fixed rules/),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/uses an earlier generation method/),
    ).not.toBeInTheDocument();
    openDetails(container);
    act(() => setLanguage("ru"));
    expect(
      screen.getByRole("heading", { name: "Почему компании связаны" }),
    ).toBeVisible();
    expect(
      screen.getByText(/ИИ выбрал и упорядочил подготовленные утверждения/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(grounded.narrative.paragraphs[0].text),
    ).toBeInTheDocument();
    expect(screen.getByText(grounded.narrative.checks[0].text)).toBeVisible();
    expect(container.querySelector(".reason-more")).toHaveAttribute("open");
    expect(grounded).toEqual(original);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("does not infer grounding from a document version alone", () => {
    show({
      ...explanation,
      provider: "ollama",
      document: {
        ...document,
        version: "readable-explanation-5.3",
        narrative: {
          paragraphs: [{ text: "An earlier saved passage.", finding_ids: [] }],
          checks: [],
        },
      },
    });
    expect(screen.getByText("An earlier saved passage.")).toBeVisible();
    expect(
      screen.getByText(/uses an earlier generation method/),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/AI selected and ordered prepared statements/),
    ).not.toBeInTheDocument();
  });

  it("keeps fallback provenance clear in Russian without calling it an accepted AI answer", () => {
    act(() => setLanguage("ru"));
    show({
      ...explanation,
      provider: "ollama",
      status: "fallback",
      document: { ...document, version: "readable-explanation-5.3" },
    });
    expect(screen.getByText(/Шаблон \(модель недоступна\)/)).toBeVisible();
    expect(
      screen.getByText(/Принятый результат ИИ отсутствует/),
    ).toBeInTheDocument();
    expect(screen.getByText("Generic saved summary.")).toBeVisible();
  });

  it("renders model text and original source values as escaped text, never HTML", () => {
    const untrusted = "<img src=x onerror=alert(1)>";
    const { container } = show({
      ...explanation,
      document: {
        ...document,
        narrative: {
          paragraphs: [{ text: untrusted, finding_ids: [] }],
          checks: [],
        },
      },
    });
    expect(screen.getByText(untrusted)).toBeVisible();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
  });
});

describe("rule-priority presentation", () => {
  it("uses saved rule scores and credits even when an explanation contains different values", () => {
    const { container } = render(
      <MemoryRouter>
        <ReviewPriority
          analysis={analysis}
          explanation={{ ...explanation, document }}
          companies={[
            {
              id: "company:1",
              kind: "company",
              name: "Synthetic Riverstone",
              company_id: 1,
            },
          ]}
          loading={false}
          unavailable={false}
        >
          <details>
            <summary>Method and version history</summary>
          </details>
        </ReviewPriority>
      </MemoryRouter>,
    );
    expect(container.querySelector(".priority-score")).toHaveTextContent(
      "27/100",
    );
    expect(
      container.querySelector(".priority-contributions"),
    ).toHaveTextContent("+25 points");
    expect(container.querySelector(".priority-score")).not.toHaveTextContent(
      "91",
    );
    expect(
      container.querySelector(".priority-contributions"),
    ).not.toHaveTextContent("+71");
    expect(screen.getByText("Not assessable")).toBeVisible();
    expect(
      screen.getByText(/not a percentage chance of wrongdoing/),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Synthetic Riverstone" }),
    ).toHaveAttribute("href", "/companies/1");
  });

  it("shows evidence strength in words and lists uncredited shared contacts", () => {
    const withAddress: AnalysisSnapshot = {
      ...analysis,
      findings: [
        ...analysis.findings,
        {
          id: "f-address",
          code: "shared_address",
          rule_version: "review-rules-5.0",
          company_ids: [1, 2],
          evidence: [],
          statements: ["Saved shared address."],
          candidate_contribution: 2,
          contribution: 0,
          dimension: "relationship",
          limitations: [],
        },
      ],
    };
    const { container } = render(
      <MemoryRouter>
        <ReviewPriority
          analysis={withAddress}
          explanation={null}
          companies={[]}
          strength="strong"
          loading={false}
          unavailable={false}
          children={null}
        />
      </MemoryRouter>,
    );
    expect(container.querySelector(".priority-uncredited")).toHaveTextContent(
      /Shared contacts count once/,
    );
    expect(container.querySelector(".priority-uncredited")).toHaveTextContent(
      "+0",
    );
    expect(container.querySelector(".priority-difference")).not.toBeNull();
    expect(screen.getByText("Strong evidence")).toBeVisible();
    expect(container.textContent).not.toContain("95/100");
  });

  it("distinguishes an unavailable read from a missing saved calculation", () => {
    const { rerender } = render(
      <MemoryRouter>
        <ReviewPriority
          analysis={null}
          explanation={null}
          companies={[]}
          loading={false}
          unavailable
          children={null}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText("Score unavailable")).toBeVisible();
    expect(screen.queryByText("Not calculated")).not.toBeInTheDocument();
    rerender(
      <MemoryRouter>
        <ReviewPriority
          analysis={null}
          explanation={null}
          companies={[]}
          loading={false}
          unavailable={false}
          children={null}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText("Not calculated")).toBeVisible();
  });
});
