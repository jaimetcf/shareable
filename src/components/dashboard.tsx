"use client";

import {
  ChevronDownIcon,
  CopyIcon,
  EyeIcon,
  EyeOffIcon,
  FileCode2Icon,
  LinkIcon,
  SearchIcon,
  Trash2Icon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
  Fragment,
  startTransition,
  useActionState,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { toast } from "sonner";

import {
  deletePage,
  updateKeypass,
  uploadPage,
  type ActionState,
} from "@/app/actions/pages";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { authClient } from "@/lib/auth-client";
import { isHostableFileName, type PageSummary } from "@/lib/page-types";
import { findMatches, searchPages } from "@/lib/search-pages";
import { sortPages, type SortKey, type SortOrder } from "@/lib/sort-pages";
import { useMediaQuery } from "@/lib/use-media-query";
import { useSortPreference } from "@/lib/use-sort-preference";
import type { CurrentUser } from "@/lib/user";

/** Below Tailwind's lg breakpoint, where the upload card sits above the list. */
export const NARROW_SCREEN = "(max-width: 1023.98px)";

/** How long the user must stop typing before the search runs. */
export const SEARCH_DELAY_MS = 500;

async function submitUpload(
  previous: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { error: "Choose an .html or .md file." };
  }
  if (!isHostableFileName(file.name)) {
    return { error: "Only .html and .md files can be hosted." };
  }
  formData.set("html", await file.text());
  formData.set("fileName", file.name);
  formData.delete("file");
  return uploadPage(previous, formData);
}

export function Dashboard({
  user,
  pages,
}: {
  user: CurrentUser;
  pages: PageSummary[];
}) {
  const router = useRouter();
  const [signingOut, startSignOut] = useTransition();
  const listRef = useRef<HTMLUListElement>(null);

  // Sorting happens here, in the browser: every page is already loaded, so a
  // new order shows at once. The choice is remembered in this browser, so it
  // stays after uploads, removals and reloads.
  const [{ key: sortKey, order: sortOrder }, setSort] = useSortPreference();

  // What is in the search field, and the text the list is filtered by. The
  // second follows the first once the user has stopped typing for a moment.
  const [searchText, setSearchText] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  useEffect(() => {
    if (searchText === appliedSearch) return;
    const timer = setTimeout(() => {
      setAppliedSearch(searchText);
      // Show the start of the newly filtered list.
      if (listRef.current) listRef.current.scrollTop = 0;
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [searchText, appliedSearch]);

  const shownPages = sortPages(searchPages(pages, appliedSearch), sortKey, sortOrder);

  function changeSort(key: SortKey, order: SortOrder) {
    setSort({ key, order });
    // Show the start of the newly ordered list.
    if (listRef.current) listRef.current.scrollTop = 0;
  }

  // On a narrow screen the upload card sits above the list, so its title can
  // fold it away to leave the list more room.
  const narrow = useMediaQuery(NARROW_SCREEN);
  const [uploadExpanded, setUploadExpanded] = useState(true);
  // A wide screen always shows the whole card. Unfold it there, so the next
  // narrow layout is measured with the card open (see below).
  if (!narrow && !uploadExpanded) setUploadExpanded(true);

  // Whenever the layout becomes narrow (including on first load), start with
  // the card folded only if, unfolded, it leaves too little room for the page
  // cards to fit without scrolling. This runs before the browser paints, so
  // the unfolded card never flashes. Later changes, such as an upload adding a
  // page, don't fold the card while the user is using it.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (narrow && list && list.scrollHeight > list.clientHeight) {
      setUploadExpanded(false);
    }
  }, [narrow]);

  function signOut() {
    startSignOut(async () => {
      await authClient.signOut();
      router.push("/sign-in");
      router.refresh();
    });
  }

  // The dashboard fills the viewport and doesn't scroll as a whole: only the
  // list of pages does, so the header and the upload card stay where they are.
  // On wide (lg) screens the upload card sits beside the list; on narrow ones
  // it sits above it and can be collapsed to leave more room for the list.
  return (
    <div className="relative h-dvh flex-none overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(1100px_circle_at_top,oklch(0.84_0.12_85/0.16),transparent_50%)]" />
      <div className="relative mx-auto flex h-full w-full max-w-5xl flex-col gap-4 px-4 py-4 sm:px-6 lg:gap-8 lg:py-8">
        <header className="flex shrink-0 items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-xl bg-primary text-sm font-semibold text-primary-foreground">
              S
            </span>
            <div>
              <p className="text-sm font-medium tracking-tight">Shareable</p>
              <p className="text-xs text-muted-foreground">{user.email}</p>
            </div>
          </div>
          <Button variant="outline" onClick={signOut} disabled={signingOut}>
            Sign out
          </Button>
        </header>

        <div className="grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:gap-6">
          {/* Scrolls on its own only if the card doesn't fit: on a narrow screen
              it may take at most 60% of the height. The padding (offset by the
              negative margin) keeps the card's outline from being clipped. */}
          <div
            data-testid="upload-panel"
            className="scrollbar-slim -m-1 max-h-[60dvh] overflow-y-auto p-1 lg:max-h-full"
          >
            <UploadCard
              foldable={narrow}
              expanded={uploadExpanded}
              onToggle={() => setUploadExpanded((current) => !current)}
            />
          </div>
          <section className="flex min-h-0 flex-col gap-3 self-stretch">
            <div className="flex shrink-0 flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="text-lg font-medium tracking-tight">Your pages</h1>
                <p className="text-sm text-muted-foreground">
                  {pages.length === 0
                    ? "Nothing hosted yet."
                    : `${pages.length} hosted ${pages.length === 1 ? "file" : "files"}`}
                </p>
              </div>
              {/* Nothing to sort with fewer than two pages. */}
              {pages.length > 1 ? (
                <SortControls sortKey={sortKey} sortOrder={sortOrder} onChange={changeSort} />
              ) : null}
            </div>
            {pages.length > 0 ? (
              <div className="relative shrink-0">
                <SearchIcon
                  aria-hidden
                  className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  type="search"
                  aria-label="Search file names"
                  placeholder="Search file names"
                  autoComplete="off"
                  value={searchText}
                  onChange={(event) => setSearchText(event.target.value)}
                  className="pl-8"
                />
              </div>
            ) : null}
            {pages.length === 0 ? (
              <Card className="border-dashed">
                <CardContent className="flex flex-col items-start gap-2 py-8">
                  <FileCode2Icon className="size-5 text-muted-foreground" />
                  <p className="font-medium">Upload an HTML or Markdown file to get a share link.</p>
                  <p className="max-w-sm text-sm text-muted-foreground">
                    Anyone with the link still needs the keypass before the page renders.
                  </p>
                </CardContent>
              </Card>
            ) : shownPages.length === 0 ? (
              <Card className="border-dashed">
                <CardContent className="py-4">
                  <p role="status" className="text-sm text-muted-foreground">
                    No file names contain the text typed
                  </p>
                </CardContent>
              </Card>
            ) : (
              <ul
                ref={listRef}
                aria-label="Hosted pages"
                className="scrollbar-slim -m-1 flex min-h-0 flex-col gap-3 overflow-y-auto overscroll-contain p-1"
              >
                {shownPages.map((page) => (
                  <li key={page.id}>
                    <PageRow page={page} search={appliedSearch} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

const ORDER_LABELS: Record<SortKey, Record<SortOrder, string>> = {
  date: { asc: "Ascending (oldest first)", desc: "Descending (newest first)" },
  name: { asc: "Ascending (A–Z)", desc: "Descending (Z–A)" },
};

// Native selects: keyboard and screen-reader friendly, and they open the
// phone's own picker on mobile. Styled to match the Input component.
const selectClassName =
  "h-8 rounded-lg border border-input bg-background px-2 text-sm text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

function SortControls({
  sortKey,
  sortOrder,
  onChange,
}: {
  sortKey: SortKey;
  sortOrder: SortOrder;
  onChange: (key: SortKey, order: SortOrder) => void;
}) {
  return (
    <div role="group" aria-label="Sort pages" className="flex flex-wrap items-center gap-2">
      <label htmlFor="sort-key" className="text-xs text-muted-foreground">
        Sort by
      </label>
      <select
        id="sort-key"
        value={sortKey}
        onChange={(event) => onChange(event.target.value as SortKey, sortOrder)}
        className={selectClassName}
      >
        <option value="date">Date added</option>
        <option value="name">File name</option>
      </select>
      <label htmlFor="sort-order" className="sr-only">
        Order
      </label>
      <select
        id="sort-order"
        value={sortOrder}
        onChange={(event) => onChange(sortKey, event.target.value as SortOrder)}
        className={selectClassName}
      >
        <option value="asc">{ORDER_LABELS[sortKey].asc}</option>
        <option value="desc">{ORDER_LABELS[sortKey].desc}</option>
      </select>
    </div>
  );
}

function UploadCard({
  foldable,
  expanded,
  onToggle,
}: {
  /** Whether the title folds the card (on narrow screens). */
  foldable: boolean;
  expanded: boolean;
  onToggle: () => void;
}) {
  const router = useRouter();
  const acknowledged = useRef<ActionState | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  // Controlled, so a failed upload keeps it. React empties the file field after
  // every submit, whether or not the upload worked.
  const [keypass, setKeypass] = useState("");
  const [state, action, pending] = useActionState(
    async (previous: ActionState | undefined, formData: FormData) => {
      const result = await submitUpload(previous, formData);
      startTransition(() => {
        setFileName(null);
        if (result.ok) setKeypass("");
      });
      return result;
    },
    undefined,
  );
  // The result whose error the user has started to fix.
  const [dismissed, setDismissed] = useState<ActionState>();
  const error = state === dismissed ? undefined : state?.error;

  // The form stays mounted while folded, keeping what was typed.
  const folded = foldable && !expanded;

  useEffect(() => {
    if (!state?.ok || acknowledged.current === state) return;
    acknowledged.current = state;
    toast.success("Page hosted.");
    router.refresh();
  }, [state, router]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {foldable ? (
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls="upload-card-body"
              onClick={onToggle}
              className="-mx-1 flex w-[calc(100%+0.5rem)] items-center justify-between gap-2 rounded-md px-1 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              Upload a page
              <ChevronDownIcon
                aria-hidden
                className={`size-4 text-muted-foreground transition-transform ${expanded ? "rotate-180" : ""}`}
              />
            </button>
          ) : (
            "Upload a page"
          )}
        </CardTitle>
        <CardDescription hidden={folded}>
          The file is stored as-is and served only after the keypass matches.
        </CardDescription>
      </CardHeader>
      <CardContent id="upload-card-body" hidden={folded}>
        <form
          action={action}
          onChange={() => setDismissed(state)}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="file">HTML or Markdown file</Label>
            <Input
              id="file"
              name="file"
              type="file"
              accept=".html,.htm,.md,text/html,text/markdown"
              required
              onChange={(event) => {
                setFileName(event.target.files?.[0]?.name ?? null);
              }}
            />
            <p className="text-xs text-muted-foreground">
              {fileName ? fileName : "Max 1.5 MB. .html, .htm or .md"}
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="upload-keypass">Keypass</Label>
            <Input
              id="upload-keypass"
              name="keypass"
              type="text"
              autoComplete="off"
              required
              minLength={4}
              maxLength={200}
              placeholder="Shared secret for this page"
              value={keypass}
              onChange={(event) => setKeypass(event.target.value)}
            />
          </div>
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          <Button type="submit" disabled={pending}>
            {pending ? "Uploading…" : "Host page"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

/** A page's file name, with a bubble around each part that matches the search. */
function FileNameTitle({ fileName, search }: { fileName: string; search: string }) {
  const matches = findMatches(fileName, search);
  // Normally a long name is cut off. With matches it wraps, so all of them show.
  if (matches.length === 0) {
    return <CardTitle className="truncate font-mono text-sm">{fileName}</CardTitle>;
  }
  return (
    <CardTitle className="font-mono text-sm break-all">
      {matches.map(({ start, end }, index) => (
        <Fragment key={start}>
          {fileName.slice(matches[index - 1]?.end ?? 0, start)}
          <mark className="rounded-full border border-primary bg-primary/20 box-decoration-clone px-1.5 py-px text-foreground">
            {fileName.slice(start, end)}
          </mark>
        </Fragment>
      ))}
      {fileName.slice(matches[matches.length - 1].end)}
    </CardTitle>
  );
}

function PageRow({ page, search }: { page: PageSummary; search: string }) {
  const router = useRouter();
  const [visible, setVisible] = useState(false);
  const [nextKeypass, setNextKeypass] = useState("");
  const [pending, startTransition] = useTransition();

  async function copy(value: string, message: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(message);
    } catch {
      toast.error("Could not copy to the clipboard.");
    }
  }

  function saveKeypass() {
    startTransition(async () => {
      const result = await updateKeypass(page.id, nextKeypass);
      if (result.error) {
        toast.error(result.error);
        return;
      }
      setNextKeypass("");
      toast.success("Keypass updated.");
      router.refresh();
    });
  }

  function remove() {
    startTransition(async () => {
      const result = await deletePage(page.id);
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Page removed.");
      router.refresh();
    });
  }

  return (
    <Card size="sm">
      <CardHeader>
        <FileNameTitle fileName={page.fileName} search={search} />
        <CardDescription>Added {page.createdLabel}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`keypass-${page.id}`}>Keypass</Label>
          <div className="flex gap-2">
            <Input
              id={`keypass-${page.id}`}
              readOnly
              value={page.keypass}
              type={visible ? "text" : "password"}
              className="font-mono"
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={visible ? "Hide keypass" : "Show keypass"}
              onClick={() => setVisible((current) => !current)}
            >
              {visible ? <EyeOffIcon /> : <EyeIcon />}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Copy keypass"
              onClick={() => copy(page.keypass, "Keypass copied.")}
            >
              <CopyIcon />
            </Button>
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            aria-label={`New keypass for ${page.fileName}`}
            value={nextKeypass}
            onChange={(event) => setNextKeypass(event.target.value)}
            placeholder="Set a new keypass"
            minLength={4}
            maxLength={200}
            autoComplete="off"
          />
          <Button
            type="button"
            variant="secondary"
            disabled={pending || nextKeypass.trim().length < 4}
            onClick={saveKeypass}
          >
            Set keypass
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              copy(`${window.location.origin}/p/${page.id}`, "Link copied.")
            }
          >
            <LinkIcon />
            Share link
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button type="button" variant="destructive" disabled={pending}>
                <Trash2Icon />
                Remove
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Remove this page?</AlertDialogTitle>
                <AlertDialogDescription>
                  {page.fileName} will be deleted and the share link will stop working.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction variant="destructive" onClick={remove}>
                  Remove
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </CardContent>
    </Card>
  );
}
