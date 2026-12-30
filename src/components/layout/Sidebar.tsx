import { useMemo, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  Award,
  BookMarked,
  BookOpen,
  Briefcase,
  ChevronDown,
  Combine,
  FlipHorizontal2,
  GraduationCap,
  Lock,
  MessageCircle,
  NotebookPen,
  PanelLeft,
  RotateCcw,
  Search,
  Sprout,
  Settings,
  Tags,
  X,
} from "lucide-react";
import { CEFR_LEVELS, getLanguage } from "@/config/languages";
import { GRAMMAR_TOPICS } from "@/config/grammar";
import type { CefrLevel } from "@/types";
import { useAppStore } from "@/store/useAppStore";
import { useUiStore } from "@/store/useUiStore";
import { useAvatarSrc } from "@/hooks/useAvatarSrc";
import { useLevelSummaries } from "@/hooks/useLetterCounts";
import { blockerHint, blockerStory, computeLevelAccess, type LevelBlocker } from "@/lib/levels";
import { useLocalization } from "@/lib/i18n/LocalizationProvider";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { LevelStepsCartoon } from "@/components/common/ModalCartoons";
import { cn } from "@/utils/cn";

// GRAMMAR-HIDDEN — the Grammar menu is temporarily switched off. Flip this
// to `true` and the menu comes back everywhere in this file at once.
const SHOW_GRAMMAR_MENU = false;

const rowClasses =
  "flex min-h-[34px] w-full items-center gap-2.5 rounded-btn px-2.5 py-1.5 text-[13px] font-medium text-fg2 no-underline transition-colors hover:bg-surface2 hover:text-fg";
const activeRowClasses =
  "bg-accent-soft text-accent-strong font-semibold hover:bg-accent-soft hover:text-accent-strong";

/** CEFR rows: icon | name | count — compact, no codes. */
const levelRowClasses =
  "grid grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-x-2.5 rounded-btn px-2.5 py-1.5 text-[13px] font-medium text-fg2 no-underline transition-colors hover:bg-surface2 hover:text-fg";

/** Meaningful progression icon per CEFR level. */
const LEVEL_ICONS: Record<CefrLevel, React.ReactNode> = {
  A1: <Sprout className="h-4 w-4" strokeWidth={1.75} />,
  A2: <BookOpen className="h-4 w-4" strokeWidth={1.75} />,
  B1: <MessageCircle className="h-4 w-4" strokeWidth={1.75} />,
  B2: <Briefcase className="h-4 w-4" strokeWidth={1.75} />,
  C1: <GraduationCap className="h-4 w-4" strokeWidth={1.75} />,
  C2: <Award className="h-4 w-4" strokeWidth={1.75} />,
};

export function Sidebar({
  open,
  onClose,
  minimized = false,
  onToggleMinimize,
}: {
  open: boolean;
  onClose: () => void;
  minimized?: boolean;
  onToggleMinimize?: () => void;
}) {
  const words = useAppStore((s) => s.words);
  const activeLanguageCode = useAppStore((s) => s.activeLanguageCode);
  const profile = useAppStore((s) => s.profile);
  const settings = useAppStore((s) => s.settings);
  const pool = useAppStore((s) => s.pool);
  const storagePersistent = useAppStore((s) => s.storagePersistent);
  const active = getLanguage(activeLanguageCode);
  const summaries = useLevelSummaries(words, activeLanguageCode ?? "");
  const access = useMemo(
    () =>
      computeLevelAccess(
        words,
        activeLanguageCode ?? "",
        settings.levelTargets,
      ),
    [words, activeLanguageCode, settings.levelTargets],
  );
  const poolCount = pool.filter(
    (p) => p.languageCode === (activeLanguageCode ?? ""),
  ).length;
  const avatarSrc = useAvatarSrc(profile?.avatarUrl);
  const { t } = useLocalization();
  // Grammar sub-menu stays mounted with the sidebar, so the open state
  // naturally survives navigation within the session (spec §2). Opening on
  // a grammar route (deep load of a topic/chapter URL) keeps the selected
  // topic visible instead of hiding it behind a closed menu.
  const location = useLocation();
  const [grammarOpen, setGrammarOpen] = useState(() =>
    location.pathname.startsWith("/grammar"),
  );
  // A locked level row never navigates — clicking it opens the explainer
  // naming the prerequisite level and what is still missing.
  const [lockedModal, setLockedModal] = useState<{
    level: CefrLevel;
    blocker: LevelBlocker;
  } | null>(null);
  // The Grammar section is "active" on every grammar route; the clicked
  // topic additionally highlights its own row. Clicking Grammar lands on
  // the first topic — the section has no page of its own.
  const grammarActive = location.pathname.startsWith("/grammar");

  const lockedModalDialog = lockedModal ? (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) setLockedModal(null);
      }}
    >
      <DialogContent size="sm">
        <DialogHeader
          title={t("sidebar.lockedModalTitle", "Complete {level} first", {
            level: lockedModal.blocker.level,
          })}
          onClose={() => setLockedModal(null)}
        />
        <DialogBody>
          <div className="flex items-center gap-3.5">
            <LevelStepsCartoon />
            <p className="text-[13.5px] leading-relaxed text-fg2">
              {blockerStory(lockedModal.blocker, lockedModal.level, t)}
            </p>
          </div>
        </DialogBody>
        <DialogFooter className="justify-end">
          <Button onClick={() => setLockedModal(null)}>
            {t("action.gotIt", "Got it")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ) : null;

  if (minimized) {
    return (
      <aside
        aria-label={t(
          "nav.primaryNavMinimized",
          "Primary navigation (minimized)",
        )}
        className={cn(
          "fixed inset-y-0 left-0 z-[60] flex w-[64px] flex-col items-center border-r border-line bg-surface transition-[width,transform] duration-200 ease-out",
          "max-lg:-translate-x-[104%] max-lg:shadow-float",
          open && "max-lg:translate-x-0",
        )}
      >
        <div className="flex min-h-16 w-full items-center justify-start border-b border-line px-2 py-2.5">
          {/* The Lexora brand mark, verbatim — the L-stroke rides currentColor
              so it follows the theme text; only the name below differs. */}
          <svg
            width="26"
            height="26"
            viewBox="0 0 32 32"
            aria-hidden="true"
            className="shrink-0"
          >
            <path
              d="M8 4v18h12"
              fill="none"
              stroke="currentColor"
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="24" cy="26" r="4" fill="#0F9D8A" />
            <circle cx="24" cy="8" r="2.5" fill="#7667D8" />
            <path
              d="M24 10.5v11.5"
              stroke="#7667D8"
              strokeWidth="1.6"
              strokeDasharray="2.5 3"
            />
          </svg>
        </div>
        <nav
          aria-label={t("nav.primaryNav", "Primary navigation")}
          className="flex w-full flex-1 flex-col items-center gap-1 overflow-y-auto py-3"
        >
          <NavLink
            to="/overview"
            title={t("nav.overview", "Overview")}
            className={({ isActive }) =>
              cn(
                "flex h-10 w-10 items-center justify-center rounded-btn text-fg2 no-underline hover:bg-surface2 hover:text-fg",
                isActive && "bg-accent-soft text-accent-strong",
              )
            }
          >
            <HomeIcon />
          </NavLink>
          {CEFR_LEVELS.map((level) => {
            const isLocked = access.locked[level.id];
            const blocker = access.blockerFor(level.id);
            if (isLocked && blocker) {
              return (
                <button
                  key={level.id}
                  type="button"
                  title={`${level.id} ${t(`level.${level.id}`, level.label)} — ${t("sidebar.lockedClickTitle", "locked: click to see what to finish first")}`}
                  onClick={() => setLockedModal({ level: level.id, blocker })}
                  className="flex h-10 w-10 items-center justify-center rounded-btn text-fg3 hover:bg-surface2 hover:text-fg"
                >
                  {LEVEL_ICONS[level.id]}
                </button>
              );
            }
            return (
              <NavLink
                key={level.id}
                to={`/language/${active?.code ?? "en"}/${level.id}`}
                title={`${level.id} ${t(`level.${level.id}`, level.label)}`}
                className={({ isActive }) =>
                  cn(
                    "flex h-10 w-10 items-center justify-center rounded-btn text-fg2 no-underline hover:bg-surface2 hover:text-fg",
                    isActive && "bg-accent-soft text-accent-strong",
                  )
                }
              >
                {/* The same progression icon as the expanded menu — the rail
                    stays all-icons; the code lives in the tooltip. */}
                {LEVEL_ICONS[level.id]}
              </NavLink>
            );
          })}
          {/* Same serial order as the expanded menu — the utilities live in
              one continuous stack after the levels instead of splitting off
              to a bottom cluster that strands them a screen away. */}
          <NavLink
            to="/my-words"
            title={t("nav.myWords", "My words")}
            className={({ isActive }) =>
              cn(
                "mt-1 flex h-10 w-10 items-center justify-center rounded-btn text-fg2 no-underline hover:bg-surface2 hover:text-fg",
                isActive && "bg-accent-soft text-accent-strong",
              )
            }
          >
            <NotebookPen className="h-[17px] w-[17px]" strokeWidth={1.75} />
          </NavLink>
          <NavLink
            to="/review"
            title={t("nav.reviewQueue", "Review queue")}
            className={({ isActive }) =>
              cn(
                "flex h-10 w-10 items-center justify-center rounded-btn text-fg2 no-underline hover:bg-surface2 hover:text-fg",
                isActive && "bg-accent-soft text-accent-strong",
              )
            }
          >
            <RotateCcw className="h-[17px] w-[17px]" strokeWidth={1.75} />
          </NavLink>
          <NavLink
            to="/opposites"
            title={t("nav.opposites", "Antonyms")}
            className={({ isActive }) =>
              cn(
                "flex h-10 w-10 items-center justify-center rounded-btn text-fg2 no-underline hover:bg-surface2 hover:text-fg",
                isActive && "bg-accent-soft text-accent-strong",
              )
            }
          >
            <FlipHorizontal2 className="h-[17px] w-[17px]" strokeWidth={1.75} />
          </NavLink>
          <NavLink
            to="/synonyms"
            title={t("nav.synonyms", "Synonyms")}
            className={({ isActive }) =>
              cn(
                "flex h-10 w-10 items-center justify-center rounded-btn text-fg2 no-underline hover:bg-surface2 hover:text-fg",
                isActive && "bg-accent-soft text-accent-strong",
              )
            }
          >
            <Combine className="h-[17px] w-[17px]" strokeWidth={1.75} />
          </NavLink>
          <NavLink
            to="/topics"
            title={t("nav.wordTopics", "Words by topic")}
            className={({ isActive }) =>
              cn(
                "flex h-10 w-10 items-center justify-center rounded-btn text-fg2 no-underline hover:bg-surface2 hover:text-fg",
                isActive && "bg-accent-soft text-accent-strong",
              )
            }
          >
            <Tags className="h-[17px] w-[17px]" strokeWidth={1.75} />
          </NavLink>
          <NavLink
            to="/search"
            title={t("nav.wordFinder", "Word finder")}
            className={({ isActive }) =>
              cn(
                "flex h-10 w-10 items-center justify-center rounded-btn text-fg2 no-underline hover:bg-surface2 hover:text-fg",
                isActive && "bg-accent-soft text-accent-strong",
              )
            }
          >
            <Search className="h-[17px] w-[17px]" strokeWidth={1.75} />
          </NavLink>
          {SHOW_GRAMMAR_MENU && (
            <NavLink
              to={`/grammar/${GRAMMAR_TOPICS[0].id}`}
              title={t("nav.grammar", "Grammar")}
              className={({ isActive }) =>
                cn(
                  "flex h-10 w-10 items-center justify-center rounded-btn text-fg2 no-underline hover:bg-surface2 hover:text-fg",
                  isActive && "bg-accent-soft text-accent-strong",
                )
              }
            >
              <BookMarked className="h-[17px] w-[17px]" strokeWidth={1.75} />
            </NavLink>
          )}
          <NavLink
            to="/settings"
            title={t("nav.settings", "Settings")}
            className={({ isActive }) =>
              cn(
                "flex h-10 w-10 items-center justify-center rounded-btn text-fg2 no-underline hover:bg-surface2 hover:text-fg",
                isActive && "bg-accent-soft text-accent-strong",
              )
            }
          >
            <Settings className="h-[17px] w-[17px]" strokeWidth={1.75} />
          </NavLink>
        </nav>
        {lockedModalDialog}
      </aside>
    );
  }

  return (
    <aside
      aria-label={t("nav.primaryNav", "Primary navigation")}
      className={cn(
        "fixed inset-y-0 left-0 z-[60] flex w-[264px] flex-col border-r border-line bg-surface transition-transform duration-200 ease-out",
        "max-lg:-translate-x-[104%] max-lg:shadow-float",
        open && "max-lg:translate-x-0",
      )}
    >
      <div className="flex min-h-16 items-center justify-between border-b border-line py-2.5 pl-[18px] pr-3.5">
        <NavLink
          to="/overview"
          aria-label={`Lexio — ${t("nav.overview", "Overview")}`}
          className="flex items-center gap-2.5 font-bold no-underline"
        >
          <svg
            width="26"
            height="26"
            viewBox="0 0 32 32"
            aria-hidden="true"
            className="shrink-0"
          >
            <path
              d="M8 4v18h12"
              fill="none"
              stroke="currentColor"
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="24" cy="26" r="4" fill="#0F9D8A" />
            <circle cx="24" cy="8" r="2.5" fill="#7667D8" />
            <path
              d="M24 10.5v11.5"
              stroke="#7667D8"
              strokeWidth="1.6"
              strokeDasharray="2.5 3"
            />
          </svg>
          <span className="text-[16.5px] tracking-tight">Lexio</span>
        </NavLink>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label={t("nav.closeNavigation", "Close navigation")}
            onClick={onClose}
            className="flex h-[38px] w-[38px] items-center justify-center rounded-btn text-fg2 hover:bg-surface2 hover:text-fg lg:hidden"
          >
            <X className="h-[18px] w-[18px]" />
          </button>
          <button
            type="button"
            aria-label={t("nav.minimizeSidebar", "Minimize sidebar")}
            title={t("nav.minimizeSidebar", "Minimize sidebar")}
            onClick={onToggleMinimize}
            className="hidden h-[30px] w-[30px] items-center justify-center rounded-btn text-fg3 hover:bg-surface2 hover:text-fg lg:flex"
          >
            <PanelLeft className="h-[18px] w-[18px]" />
          </button>
        </div>
      </div>

      <nav
        aria-label={t("nav.primaryNav", "Primary navigation")}
        className="flex-1 overflow-y-auto px-2.5 pb-4 pt-3"
      >
        <NavLink
          to="/overview"
          className={({ isActive }) =>
            cn(rowClasses, "text-fg", isActive && activeRowClasses)
          }
        >
          <span className="flex [&_svg]:h-[17px] [&_svg]:w-[17px]">
            <HomeIcon />
          </span>
          <span className="min-w-0 flex-1 truncate">
            {t("nav.overview", "Overview")}
          </span>
        </NavLink>

        <div className="mt-1.5 flex flex-col gap-0.5">
          {CEFR_LEVELS.map((level) => {
            const total = summaries[level.id]?.total ?? 0;
            const target = settings.levelTargets[level.id] ?? 0;
            const isLocked = access.locked[level.id];
            const blocker = access.blockerFor(level.id);
            const renderRow = (isActive: boolean) => (
              <>
                <span
                  className={cn(
                    "flex items-center justify-center",
                    isActive ? "text-accent-strong" : "text-fg",
                  )}
                >
                  {LEVEL_ICONS[level.id]}
                </span>
                <span
                  className={cn(
                    "truncate text-fg",
                    isActive && "text-accent-strong",
                  )}
                >
                  {t(`level.${level.id}`, level.label)}
                  <span
                    className={cn(
                      "font-normal text-[11px]",
                      isActive ? "text-accent-strong" : "text-fg3",
                    )}
                  >
                    {" "}
                    [{level.id}]
                  </span>
                </span>
                {isLocked ? (
                  <span
                    className="flex items-center justify-end text-fg3"
                    title={blocker
                      ? blockerHint(blocker, t)
                      : t("sidebar.levelLocked", "Complete {level} first", {
                          level: level.id,
                        })}
                  >
                    <Lock className="h-3.5 w-3.5" />
                  </span>
                ) : (
                  <span
                    className={cn(
                      "text-right text-[11.5px] font-semibold tabular-nums",
                      isActive
                        ? "text-accent-strong"
                        : total > 0
                          ? "text-fg2"
                          : "text-fg3",
                    )}
                    title={target > 0 ? `${total}/${target}` : undefined}
                  >
                    {target > 0 ? `${total}/${target}` : total}
                  </span>
                )}
              </>
            );
            // A locked level never navigates — the click opens the
            // explainer instead of the page.
            if (isLocked && blocker) {
              return (
                <button
                  key={level.id}
                  type="button"
                  className={cn(levelRowClasses, "text-left")}
                  onClick={() => setLockedModal({ level: level.id, blocker })}
                >
                  {renderRow(false)}
                </button>
              );
            }
            return (
              <NavLink
                key={level.id}
                to={`/language/${active?.code ?? "en"}/${level.id}`}
                className={({ isActive }) =>
                  cn(levelRowClasses, isActive && activeRowClasses)
                }
              >
                {({ isActive }) => renderRow(isActive)}
              </NavLink>
            );
          })}
        </div>

        <NavLink
          to="/my-words"
          className={({ isActive }) =>
            cn(rowClasses, "mt-1 text-fg", isActive && activeRowClasses)
          }
        >
          <span className="flex [&_svg]:h-[17px] [&_svg]:w-[17px]">
            <NotebookPen />
          </span>
          <span className="flex-1">{t("nav.myWords", "My words")}</span>
          {poolCount > 0 ? (
            <span className="text-right text-[11.5px] font-semibold tabular-nums text-fg3">
              {poolCount}
            </span>
          ) : null}
        </NavLink>
        <NavLink
          to="/review"
          className={({ isActive }) =>
            cn(rowClasses, "text-fg", isActive && activeRowClasses)
          }
        >
          <span className="flex [&_svg]:h-[17px] [&_svg]:w-[17px]">
            <RotateCcw />
          </span>
          <span className="flex-1">{t("nav.reviewQueue", "Review queue")}</span>
        </NavLink>
        <NavLink
          to="/opposites"
          className={({ isActive }) =>
            cn(rowClasses, "text-fg", isActive && activeRowClasses)
          }
        >
          <span className="flex [&_svg]:h-[17px] [&_svg]:w-[17px]">
            <FlipHorizontal2 />
          </span>
          <span className="flex-1">{t("nav.opposites", "Antonyms")}</span>
        </NavLink>
        <NavLink
          to="/synonyms"
          className={({ isActive }) =>
            cn(rowClasses, "text-fg", isActive && activeRowClasses)
          }
        >
          <span className="flex [&_svg]:h-[17px] [&_svg]:w-[17px]">
            <Combine />
          </span>
          <span className="flex-1">{t("nav.synonyms", "Synonyms")}</span>
        </NavLink>
        <NavLink
          to="/topics"
          className={({ isActive }) =>
            cn(rowClasses, "text-fg", isActive && activeRowClasses)
          }
        >
          <span className="flex [&_svg]:h-[17px] [&_svg]:w-[17px]">
            <Tags />
          </span>
          <span className="flex-1">{t("nav.wordTopics", "Words by topic")}</span>
        </NavLink>
        <NavLink
          to="/search"
          className={({ isActive }) =>
            cn(rowClasses, "text-fg", isActive && activeRowClasses)
          }
        >
          <span className="flex [&_svg]:h-[17px] [&_svg]:w-[17px]">
            <Search />
          </span>
          <span className="flex-1">{t("nav.wordFinder", "Word finder")}</span>
        </NavLink>
        {SHOW_GRAMMAR_MENU && (
          <div>
            {/* One shared pill behind label + chevron, so the toggle never
              sits visually outside the row's background. */}
            <div
              className={cn(
                "flex items-center rounded-btn transition-colors",
                grammarActive ? "bg-accent-soft" : "hover:bg-surface2",
              )}
            >
              <NavLink
                to={`/grammar/${GRAMMAR_TOPICS[0].id}`}
                onClick={() => setGrammarOpen(true)}
                className={cn(
                  "flex min-h-[34px] min-w-0 flex-1 items-center gap-2.5 rounded-btn px-2.5 py-1.5 text-[13px] font-medium no-underline transition-colors",
                  grammarActive
                    ? "font-semibold text-accent-strong"
                    : "text-fg",
                )}
              >
                <span
                  className={cn(
                    "flex [&_svg]:h-[17px] [&_svg]:w-[17px]",
                    grammarActive ? "text-accent-strong" : "text-fg",
                  )}
                >
                  <BookMarked />
                </span>
                <span className="flex-1">{t("nav.grammar", "Grammar")}</span>
              </NavLink>
              <button
                type="button"
                aria-expanded={grammarOpen}
                aria-controls="grammar-submenu"
                aria-label={
                  grammarOpen
                    ? t("nav.collapseGrammar", "Collapse Grammar")
                    : t("nav.expandGrammar", "Expand Grammar")
                }
                title={
                  grammarOpen
                    ? t("nav.collapseGrammar", "Collapse Grammar")
                    : t("nav.expandGrammar", "Expand Grammar")
                }
                onClick={() => setGrammarOpen((v) => !v)}
                className={cn(
                  "mr-1 flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-md transition-colors",
                  grammarActive
                    ? "text-accent-strong"
                    : "text-fg3 hover:bg-surface2 hover:text-fg",
                )}
              >
                <ChevronDown
                  className={cn(
                    "h-3.5 w-3.5 transition-transform duration-150",
                    !grammarOpen && "-rotate-90",
                  )}
                />
              </button>
            </div>
            {grammarOpen ? (
              <div
                id="grammar-submenu"
                className="mt-0.5 flex flex-col gap-0.5 pb-1 pl-[37px] pr-2"
              >
                {GRAMMAR_TOPICS.map((topic) => (
                  <NavLink
                    key={topic.id}
                    to={`/grammar/${topic.id}`}
                    className={({ isActive }) =>
                      cn(
                        "flex min-h-[30px] items-center gap-2 rounded-btn px-2.5 py-1 text-[12.5px] font-medium text-fg2 no-underline transition-colors hover:bg-surface2 hover:text-fg",
                        isActive &&
                          "bg-accent-soft font-semibold text-accent-strong",
                      )
                    }
                  >
                    <topic.icon
                      className="h-[14px] w-[14px] shrink-0"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {t(`grammar.topic.${topic.id}`, topic.label)}
                    </span>
                  </NavLink>
                ))}
              </div>
            ) : null}
          </div>
        )}
        <NavLink
          to="/settings"
          className={({ isActive }) =>
            cn(rowClasses, "text-fg", isActive && activeRowClasses)
          }
        >
          <span className="flex [&_svg]:h-[17px] [&_svg]:w-[17px]">
            <Settings />
          </span>
          <span className="flex-1">{t("nav.settings", "Settings")}</span>
        </NavLink>
      </nav>

      <div className="flex flex-col gap-2 border-t border-line p-2.5">
        {profile ? (
          <div className="flex items-center gap-2.5 px-1 py-0.5">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent-soft text-[12.5px] font-bold text-accent-strong"
            >
              {avatarSrc ? (
                <img src={avatarSrc} alt="" className="h-9 w-9 object-cover" />
              ) : (
                (profile.displayName || "L")
                  .split(/\s+/)
                  .map((p) => p[0])
                  .slice(0, 2)
                  .join("")
                  .toUpperCase()
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13.5px] font-semibold text-fg">
                {profile.displayName}
              </span>
              <span className="block truncate text-[11.5px] text-fg3">
                {profile.email || t("profile.noEmail", "No email set")}
              </span>
            </span>
          </div>
        ) : null}
        {!storagePersistent ? (
          <p
            role="note"
            className="rounded-btn bg-warning-soft px-2.5 py-2 text-[11.5px] text-warning-strong"
          >
            {t(
              "nav.privacyNote",
              "Private browsing blocks saving — data will not persist.",
            )}
          </p>
        ) : null}
      </div>
      {lockedModalDialog}
    </aside>
  );
}

function HomeIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-[17px] w-[17px]"
    >
      <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <path d="M9 22V12h6v10" />
    </svg>
  );
}
