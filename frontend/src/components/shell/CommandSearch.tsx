import { useEffect, useId, useState, type KeyboardEvent } from "react";
import { useNavigate } from "react-router-dom";
import * as Dialog from "@radix-ui/react-dialog";
import {
  ArrowRightIcon,
  Building2Icon,
  SearchIcon,
  type LucideIcon,
} from "lucide-react";
import { translate as t, useI18n } from "../../i18n";
import { queryPath, useApi } from "../../lib/api";
import type { Company, Paginated } from "../../lib/types";
import { cx, formatCount } from "../../lib/utils";
import { Deepo } from "../deepo/Deepo";
import { useSession } from "../Session";
import { NAVIGATION } from "./navigation";

interface Choice {
  id: string;
  title: string;
  detail?: string;
  icon: LucideIcon;
  to: string;
}
const PAUSE_MS = 220;
/** The server rejects shorter and longer searches; the field keeps to that. */
const LONGEST = 100;

/** Ctrl K: find a saved company by name or BIN, or jump to a section. */
export function CommandSearch({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  useI18n();
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="command-overlay" />
        <Dialog.Content className="ui command" aria-describedby={undefined}>
          <Dialog.Title className="sr-only">
            {t("Search companies")}
          </Dialog.Title>
          <CommandBody close={() => onOpenChange(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function CommandBody({ close }: { close: () => void }) {
  const id = useId();
  const navigate = useNavigate();
  const { user } = useSession();
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [lit, setLit] = useState(0);
  const typed = text.trim();
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(typed), PAUSE_MS);
    return () => window.clearTimeout(timer);
  }, [typed]);
  const found = useApi<Paginated<Company>>(
    query && user.role !== "anonymous"
      ? queryPath("companies/", { search: query, page_size: 6 })
      : null,
  );
  const waiting = typed !== query || found.loading;
  const companies: Choice[] = (typed ? (found.data?.results ?? []) : []).map(
    (company) => ({
      id: "company-" + company.id,
      title: company.name,
      detail: [t("BIN") + " " + company.bin, company.city]
        .filter(Boolean)
        .join(" · "),
      icon: Building2Icon,
      to: "/companies/" + company.id,
    }),
  );
  const sections: Choice[] = NAVIGATION.flatMap(({ items }) => items)
    .filter(
      ({ external, staff, member, name }) =>
        !external &&
        (!staff || user.role === "staff") &&
        (!member || user.role !== "anonymous") &&
        t(name).toLocaleLowerCase().includes(typed.toLocaleLowerCase()),
    )
    .map(({ path, name, icon }) => ({
      id: "section-" + path,
      title: t(name),
      icon,
      to: path,
    }));
  const all: Choice[] = typed
    ? [
        ...companies,
        {
          id: "all",
          title: t("All results for “{query}”", { query: typed }),
          detail: found.data ? formatCount(found.data.count) : undefined,
          icon: SearchIcon,
          to: "/companies?search=" + encodeURIComponent(typed),
        },
        ...sections,
      ]
    : sections;
  const active = Math.min(lit, all.length - 1);
  function pick(choice: Choice | undefined) {
    if (!choice) return;
    close();
    navigate(choice.to);
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return;
    const move = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (move) {
      event.preventDefault();
      const next = (active + move + all.length) % all.length;
      setLit(next);
      document
        .getElementById(`${id}-${next}`)
        ?.scrollIntoView?.({ block: "nearest" });
    } else if (event.key === "Enter") {
      event.preventDefault();
      // While results are on their way, Enter opens the full list instead.
      pick(
        typed && waiting ? all.find((item) => item.id === "all") : all[active],
      );
    }
  }
  const option = (choice: Choice) => {
    const index = all.indexOf(choice);
    const { icon: Icon } = choice;
    return (
      <div
        key={choice.id}
        id={`${id}-${index}`}
        role="option"
        aria-selected={index === active}
        className={cx("command-option", index === active && "is-lit")}
        onPointerMove={() => setLit(index)}
        onClick={() => pick(choice)}
      >
        <span className="command-icon">
          <Icon aria-hidden="true" />
        </span>
        <span className="command-name">
          <strong>{choice.title}</strong>
          {choice.detail && <small>{choice.detail}</small>}
        </span>
        <ArrowRightIcon aria-hidden="true" />
      </div>
    );
  };
  const nothing = Boolean(typed) && !waiting && !companies.length;
  return (
    <>
      <div className="command-field" role="search">
        <SearchIcon aria-hidden="true" />
        <input
          autoFocus
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={id}
          aria-activedescendant={all.length ? `${id}-${active}` : undefined}
          aria-label={t("Search companies")}
          placeholder={t("Search company or BIN")}
          autoComplete="off"
          maxLength={LONGEST}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setLit(0);
          }}
          onKeyDown={onKeyDown}
        />
        <kbd>Esc</kbd>
      </div>
      <div
        className="command-results"
        id={id}
        role="listbox"
        aria-label={t("Results")}
      >
        {companies.map(option)}
        {found.error && typed && (
          <p className="command-note" role="alert">
            {t(found.error.message)}
          </p>
        )}
        {nothing && !found.error && (
          <div className="command-empty">
            <span>
              <Deepo act="shrug" />
            </span>
            <p>{t("No saved company matches. Check the name or the BIN.")}</p>
          </div>
        )}
        {all.filter((item) => item.id === "all").map(option)}
        {sections.length > 0 && (
          <p className="command-title">{t("Sections")}</p>
        )}
        {sections.map(option)}
      </div>
      <span className="command-wait" data-on={Boolean(typed) && waiting} />
    </>
  );
}
