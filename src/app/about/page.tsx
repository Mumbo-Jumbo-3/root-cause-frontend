import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { Dashboard, Section } from "@/components/dashboard";

export const metadata: Metadata = {
  title: "About | Root Cause",
  description:
    "How Root Cause researches a health question, step by step, and the sources it searches.",
};

// Keep both lists and the steps below in line with the backend's config.py, graph.py,
// data_hub.py and replies.py.
const trustedAccounts = [
  "helios_movement",
  "grimhood",
  "aestheticprimal",
  "hubermanlab",
  "foundmyfitness",
  "outdoctrination",
  "AJA_Cortes",
  "ChrisMasterjohn",
  "BradStanfieldMD",
  "theholisticnick",
];
const womensHealthAccounts = [
  "BioavailableNd",
  "iam_preethi",
  "LilyNicholsRDN",
  "celestialbe1ng",
];

type Branch = { title: string; text: string; model?: string };
type Step = {
  title: string;
  model?: string;
  text: ReactNode;
  branches?: Branch[];
};

const steps: Step[] = [
  {
    title: "Understand the question",
    model: "Claude Haiku 5.5",
    text: "A follow-up is first rewritten so it makes sense on its own. Every question is then expanded into a few short search queries. This step also spots women’s-health questions and questions about a specific creator. Small talk and requests to reword the last answer skip the research and get a direct reply. Questions from a connected agent are always researched.",
  },
  {
    title: "Search trusted sources",
    model: "Voyage 4 Large",
    text: "These searches run at the same time. Each one matches by meaning and by exact words.",
    branches: [
      {
        title: "Research archive",
        text: "Searched twice: once with your question, once with the expanded queries.",
      },
      {
        title: "Trusted X accounts",
        text: `Posts from ${trustedAccounts.length} creators. If you name one, the search focuses on them.`,
      },
      {
        title: "Women’s-health X accounts",
        text: `Posts from ${womensHealthAccounts.length} more creators, for women’s-health questions only.`,
      },
    ],
  },
  {
    title: "Rank the evidence",
    model: "Voyage Rerank 2.5",
    text: "The two sets of archive results are merged. A ranking model then scores every passage and post against your question and drops the weak matches. Up to 12 archive passages move on, no more than 5 from any one work, along with up to 40 posts from the trusted accounts and 24 from the women’s-health accounts.",
  },
  {
    title: "Read replies and quotes",
    model: "Claude Haiku 5.5 · Sonnet 5.5",
    text: "When a creator replies to or quotes someone else, Claude reads the exchange first. The answer gets the creator’s own words and the topic they were responding to, never the other person’s claims. The one exception is a claim the creator clearly agreed with: it is copied word for word and checked by a second model. Replies that make no health point are dropped.",
  },
  {
    title: "Check for gaps",
    model: "Claude Sonnet 5",
    text: "Clearly strong evidence passes right away. Otherwise, Claude reads it and decides whether it covers your question.",
    branches: [
      {
        title: "Enough evidence",
        text: "Goes straight to writing the answer.",
      },
      {
        title: "Gaps, or a failed search",
        model: "Grok 4.7",
        text: "Searches all of X for more before writing.",
      },
    ],
  },
  {
    title: "Write the answer",
    model: "Claude Sonnet 5.5",
    text: "Claude writes one answer from the passages and posts, with citations that point to the text behind each claim. A point several creators make counts for more than one creator’s view, and a creator’s newer post wins over an older one they’ve moved on from. When sources disagree, the answer names who is on each side and says which advice it would follow and why.",
  },
  {
    title: "Pay the creators",
    text: (
      <>
        When an answer cites creators, they share half of the paid credits it
        used, split by how much of the answer cites each of them.{" "}
        <Link
          href="/creators"
          className="text-primary hover:underline"
        >
          See creator earnings
        </Link>
      </>
    ),
  },
];

function ModelName({ children }: { children: ReactNode }) {
  return <span className="text-muted-foreground text-xs">{children}</span>;
}

function Pipeline() {
  return (
    <ol>
      {steps.map(({ title, model, text, branches }, index) => (
        <li
          key={title}
          className="group relative flex gap-4 pb-8 last:pb-0"
        >
          <span
            aria-hidden
            className="absolute top-8 bottom-0 left-4 w-px bg-white/20 group-last:hidden"
          />
          <span
            aria-hidden
            className="border-primary/60 text-primary flex size-8 shrink-0 items-center justify-center rounded-full border text-sm font-medium tabular-nums"
          >
            {index + 1}
          </span>
          <div className="min-w-0 flex-1 space-y-2 pt-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h3 className="text-base font-medium">{title}</h3>
              {model && <ModelName>{model}</ModelName>}
            </div>
            <p className="text-foreground/80 leading-6">{text}</p>
            {branches && (
              <ul className="grid gap-2 pt-1 sm:auto-cols-fr sm:grid-flow-col">
                {branches.map((branch) => (
                  <li
                    key={branch.title}
                    className="bg-card space-y-1 rounded-xl p-3"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                      <h4 className="font-medium">{branch.title}</h4>
                      {branch.model && <ModelName>{branch.model}</ModelName>}
                    </div>
                    <p className="text-foreground/75 text-xs leading-5">
                      {branch.text}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

function SourceLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-primary hover:underline"
    >
      {children}
    </a>
  );
}

function Accounts({ handles }: { handles: string[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1">
      {handles.map((handle) => (
        <li key={handle}>
          <SourceLink href={"https://x.com/" + handle}>@{handle}</SourceLink>
        </li>
      ))}
    </ul>
  );
}

const sources: { title: string; content: ReactNode }[] = [
  {
    title: "Research archive",
    content: (
      <p>
        More than 300 documents: writing by{" "}
        <SourceLink href="https://expulsia.com/health/peat-index">
          Ray Peat
        </SourceLink>
        , George Ferman, and Grimhood, plus guides to individual nutrients,
        supplements and peptides.
      </p>
    ),
  },
  {
    title: "Trusted X accounts",
    content: <Accounts handles={trustedAccounts} />,
  },
  {
    title: "Women’s-health X accounts",
    content: <Accounts handles={womensHealthAccounts} />,
  },
  {
    title: "The rest of X",
    content: <p>Searched only when the sources above leave gaps.</p>,
  },
];

export default function AboutPage() {
  return (
    <Dashboard>
      <h1 className="text-3xl font-semibold tracking-tight">About</h1>
      <p>
        Root Cause is an AI health agent. It researches your question in a
        curated archive and in posts from creators we trust, then writes an
        answer that cites them. Ask in the chat here, or from Claude or ChatGPT
        once you’ve{" "}
        <Link
          href="/connect"
          className="text-primary hover:underline"
        >
          connected it
        </Link>
        .
      </p>
      <Section title="How your question gets answered">
        <Pipeline />
        <p className="text-foreground/80 border-t border-white/15 pt-4 leading-6">
          Every researched answer keeps its research steps. Open them in the
          chat to see what was searched, what was found, and whether the
          evidence was judged sufficient.
        </p>
        <Link
          href="/chat"
          className="text-primary inline-flex items-center gap-1 hover:underline"
        >
          Ask a question
          <ArrowRight className="size-4" />
        </Link>
      </Section>
      <Section title="Sources, most trusted first">
        <ol className="divide-y divide-white/10">
          {sources.map(({ title, content }, index) => (
            <li
              key={title}
              className="flex gap-3 py-4 first:pt-0 last:pb-0"
            >
              <span
                aria-hidden
                className="text-foreground/60 w-4 shrink-0 tabular-nums"
              >
                {index + 1}
              </span>
              <div className="min-w-0 space-y-1 leading-6">
                <h3 className="font-medium">{title}</h3>
                <div className="text-foreground/80">{content}</div>
              </div>
            </li>
          ))}
        </ol>
      </Section>
    </Dashboard>
  );
}
