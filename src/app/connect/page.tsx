"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { Copy, Download, ExternalLink, KeyRound } from "lucide-react";
import useSWR, { useSWRConfig } from "swr";
import { Dashboard, Section, Notice, dateLabel } from "@/components/dashboard";
import { RequireSignIn } from "@/providers/Account";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

function Snippet({
  text,
  label = "Copy snippet",
}: {
  text: string;
  label?: string;
}) {
  const [state, setState] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("Copied");
    } catch {
      setState("Select the text to copy manually.");
    }
  }
  return (
    <div className="bg-card space-y-2 rounded-xl p-4">
      <pre className="text-primary text-xs leading-5 break-all whitespace-pre-wrap">
        {text}
      </pre>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={copy}
        >
          <Copy />
          {label}
        </Button>
        <span
          role="status"
          className="text-foreground/70 text-xs"
        >
          {state}
        </span>
      </div>
    </div>
  );
}

const origin = process.env.NEXT_PUBLIC_BACKEND_URL?.replace(/\/$/, "");
const endpoint = origin + "/mcp";
const KEY = "rc_live_YOUR_KEY";
const server = (entry: object) =>
  JSON.stringify({ mcpServers: { "root-cause": entry } }, null, 2);
const auth = (key: string) => ({ Authorization: "Bearer " + key });
// Claude's documented link: opens "Add custom connector" with these fields filled in.
const addToClaude =
  "https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=" +
  encodeURIComponent("Root Cause") +
  "&connectorUrl=" +
  encodeURIComponent(endpoint);
const claudeCode = "claude mcp add --transport http root-cause " + endpoint;
const restExample = `curl -sS ${origin}/v1/ask \\
  -H "Authorization: Bearer $ROOT_CAUSE_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"question":"What is magnesium?"}'

curl -sS ${origin}/v1/balance \\
  -H "Authorization: Bearer $ROOT_CAUSE_API_KEY"`;

type Step = {
  text: ReactNode;
  snippet?: (key: string) => string;
  copy?: string;
};
// Steps to follow, or why this method isn't available on the surface.
type Method = Step[] | string;
type Surface = { signIn: Method; key: Method };

const claudeConnector = (note = ""): Step[] => [
  {
    text: (
      <>
        <p>Add Root Cause to Claude, then sign in and approve.{note}</p>
        <Button
          className="mt-2"
          asChild
        >
          <a
            href={addToClaude}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink />
            Add to Claude
          </a>
        </Button>
      </>
    ),
  },
  {
    text: "Or choose Add custom connector in Claude and paste this URL:",
    snippet: () => endpoint,
    copy: "Copy URL",
  },
];
const restApi = (guide: string): Surface => ({
  signIn: "This agent calls the Root Cause API, which uses a key.",
  key: [
    { text: guide },
    {
      text: (
        <>
          Store your key as <code>ROOT_CAUSE_API_KEY</code>, then run:
        </>
      ),
      snippet: () => restExample,
    },
    {
      text: (
        <>
          <p>
            For follow-ups, send the returned <code>conversation_id</code>. Add{" "}
            <code>&quot;include_trace&quot;: true</code> for research details.
          </p>
          <Button
            className="mt-2"
            variant="outline"
            asChild
          >
            <a
              href={origin + "/skill.md"}
              download="SKILL.md"
            >
              <Download />
              Download SKILL.md
            </a>
          </Button>
        </>
      ),
    },
  ],
});
const noKey = (app: string) =>
  `${app} connects by signing in. It doesn’t accept API keys.`;

const agents: Record<string, Record<string, Surface>> = {
  Claude: {
    "Web and mobile": {
      signIn: claudeConnector(),
      key: noKey("Claude on the web and mobile"),
    },
    "Desktop app": {
      signIn: claudeConnector(
        " Connectors you add to your account also appear in the desktop app.",
      ),
      key: [
        {
          text: "In Claude Desktop, open Settings → Developer → Edit Config. Merge this into claude_desktop_config.json, then restart Claude. Requires Node.js.",
          snippet: (key) =>
            server({
              command: "npx",
              args: [
                "-y",
                "mcp-remote",
                endpoint,
                "--header",
                "Authorization: Bearer " + key,
              ],
            }),
        },
      ],
    },
    "Claude Code": {
      signIn: [
        { text: "Run:", snippet: () => claudeCode, copy: "Copy command" },
        {
          text: (
            <>
              Then run <code>/mcp</code> in Claude Code and sign in.
            </>
          ),
        },
      ],
      key: [
        {
          text: "Run:",
          snippet: (key) =>
            `${claudeCode} \\\n  --header "Authorization: Bearer ${key}"`,
          copy: "Copy command",
        },
      ],
    },
  },
  ChatGPT: {
    "Web, desktop and mobile": {
      signIn: [
        {
          text: "With developer mode enabled, create an app in Settings → Apps. Choose OAuth, paste this URL, then sign in and approve.",
          snippet: () => endpoint,
          copy: "Copy URL",
        },
      ],
      key: noKey("ChatGPT"),
    },
    Codex: {
      signIn: [
        {
          text: "Run:",
          snippet: () =>
            `codex mcp add root-cause --url ${endpoint}\ncodex mcp login root-cause`,
          copy: "Copy commands",
        },
      ],
      key: [
        {
          text: "Add the export to your shell profile, then run the add command:",
          snippet: (key) =>
            `export ROOT_CAUSE_API_KEY=${key}\ncodex mcp add root-cause --url ${endpoint} \\\n  --bearer-token-env-var ROOT_CAUSE_API_KEY`,
          copy: "Copy commands",
        },
      ],
    },
  },
  Cursor: {
    Cursor: {
      signIn: [
        {
          text: "Merge this into .cursor/mcp.json, enable Root Cause in your MCP settings, and sign in when Cursor asks.",
          snippet: () => server({ url: endpoint }),
        },
      ],
      key: [
        {
          text: "Merge this into .cursor/mcp.json and enable Root Cause in your MCP settings.",
          snippet: (key) => server({ url: endpoint, headers: auth(key) }),
        },
      ],
    },
  },
  Antigravity: {
    Antigravity: {
      signIn: [
        {
          text: "Merge this entry into mcp_config.json, refresh your MCP servers, and sign in when prompted.",
          snippet: () => server({ serverUrl: endpoint }),
        },
      ],
      key: [
        {
          text: "Merge this entry into mcp_config.json and refresh your MCP servers.",
          snippet: (key) => server({ serverUrl: endpoint, headers: auth(key) }),
        },
      ],
    },
  },
  Hermes: {
    Hermes: restApi(
      "Install SKILL.md in your agent’s skills directory and give Hermes the API key through its environment.",
    ),
  },
  "Grok Bot": {
    "Grok Bot": restApi(
      "Add this POST request to your bot’s health question handler and set the key in the bot’s environment.",
    ),
  },
  Muse: {
    Muse: restApi(
      "Configure an HTTP action in your Muse workflow using this example. Keep the key in the workflow’s secrets.",
    ),
  },
  REST: {
    REST: restApi("Call the API from your own code or terminal."),
  },
};

function CreateKey({
  label,
  secret,
  onCreate,
}: {
  label: string;
  secret?: string;
  onCreate: (key: string) => void;
}) {
  const { ready, authenticated, login } = usePrivy();
  const { mutate } = useSWRConfig();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  async function create() {
    setBusy(true);
    setFailure(undefined);
    try {
      const { key } = await api<{ id: string; key: string }>("/api-keys", {
        method: "POST",
        body: { label: label.slice(0, 64) },
      });
      onCreate(key);
      await mutate("/api-keys");
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(false);
    }
  }
  if (secret)
    return (
      <>
        <p>
          Save your key now. It’s only shown once, and it’s filled in below.
        </p>
        <Snippet
          text={secret}
          label="Copy key"
        />
      </>
    );
  if (!ready) return <p>Create an API key.</p>;
  if (!authenticated)
    return (
      <>
        <p>Sign in to Root Cause to create an API key.</p>
        <Button
          className="mt-2"
          size="sm"
          onClick={() => login()}
        >
          Sign in
        </Button>
      </>
    );
  return (
    <>
      <p>Create an API key. Anyone with it can spend your credits.</p>
      <Button
        className="mt-2"
        size="sm"
        disabled={busy}
        onClick={create}
      >
        <KeyRound />
        {busy ? "Creating…" : "Create key"}
      </Button>
      <Notice error={failure} />
    </>
  );
}

function MethodCard({
  title,
  hint,
  method,
  recommended,
  first,
  secret = KEY,
}: {
  title: string;
  hint: string;
  method: Method;
  recommended: boolean;
  first?: ReactNode;
  secret?: string;
}) {
  const unavailable = typeof method === "string";
  return (
    <div
      className={cn(
        "min-w-0 space-y-3 rounded-xl border p-4",
        recommended ? "border-primary" : "border-white/15",
        unavailable && "text-foreground/65 border-dashed",
      )}
    >
      <div>
        <h3 className="flex items-center gap-2 text-base font-medium">
          {title}
          {recommended && (
            <span className="bg-primary/15 text-primary rounded-full px-2 py-0.5 text-xs font-normal">
              Recommended
            </span>
          )}
        </h3>
        {!unavailable && <p className="text-foreground/70 text-xs">{hint}</p>}
      </div>
      {unavailable ? (
        <p>{method}</p>
      ) : (
        <ol className="list-decimal space-y-4 pl-5">
          {first && <li>{first}</li>}
          {method.map((step, index) => (
            <li
              key={index}
              className="space-y-2"
            >
              {typeof step.text === "string" ? <p>{step.text}</p> : step.text}
              {step.snippet && (
                <Snippet
                  text={step.snippet(secret)}
                  label={step.copy}
                />
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function Picker({
  label,
  options,
  value,
  onChange,
  segmented,
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (value: string) => void;
  segmented?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "flex flex-wrap gap-2",
        segmented && "inline-flex gap-1 rounded-lg bg-white/5 p-1",
      )}
    >
      {options.map((name) => (
        <Button
          key={name}
          size="sm"
          aria-pressed={value === name}
          variant={segmented ? "ghost" : value === name ? "default" : "outline"}
          className={cn(segmented && value === name && "bg-white/15")}
          onClick={() => onChange(name)}
        >
          {name}
        </Button>
      ))}
    </div>
  );
}

function Setup() {
  const [agent, setAgent] = useState("Claude");
  const [surface, setSurface] = useState("Web and mobile");
  const [secret, setSecret] = useState<string>();
  if (!origin)
    return <Notice error="The agent server URL is not configured." />;
  const surfaces = Object.keys(agents[agent]);
  const current = surfaces.includes(surface) ? surface : surfaces[0];
  const { signIn, key } = agents[agent][current];
  const canSignIn = typeof signIn !== "string";
  return (
    <Section title="Choose an agent">
      <Picker
        label="Agent"
        options={Object.keys(agents)}
        value={agent}
        onChange={(name) => {
          setAgent(name);
          setSurface(Object.keys(agents[name])[0]);
        }}
      />
      {surfaces.length > 1 && (
        <div className="space-y-2">
          <p className="text-foreground/75">Where you use {agent}</p>
          <Picker
            label="Where you use it"
            options={surfaces}
            value={current}
            onChange={setSurface}
            segmented
          />
        </div>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        <MethodCard
          title="Sign in"
          hint="Sign in with your Root Cause account. No key to manage."
          method={signIn}
          recommended={canSignIn}
        />
        <MethodCard
          title="API key"
          hint="Use a personal key. Revoke it any time below."
          method={key}
          recommended={!canSignIn}
          secret={secret}
          first={
            <CreateKey
              label={current === agent ? agent : `${agent} · ${current}`}
              secret={secret}
              onCreate={setSecret}
            />
          }
        />
      </div>
      {canSignIn && (
        <div className="text-foreground/70 space-y-1 text-xs break-words">
          <p>
            Review the permissions when you sign in. The agent can use{" "}
            <code>ask_root_cause</code> and <code>get_balance</code>.
          </p>
          <p>
            MCP server · <code>{endpoint}</code>
          </p>
          <p>
            Authorization · <code>{origin}/oauth/authorize</code>
          </p>
        </div>
      )}
    </Section>
  );
}

type Key = {
  id: string;
  label: string;
  prefix: string;
  last_used_at?: string;
  revoked_at?: string;
};
type Grant = {
  id: string;
  client_name: string;
  scopes: string[];
  created_at: string;
};
function Credentials() {
  const keys = useSWR<{ items: Key[] }>("/api-keys");
  const grants = useSWR<{ items: Grant[] }>("/oauth/grants");
  const [secret, setSecret] = useState<{ id: string; key: string }>();
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setFailure(undefined);
    try {
      await action();
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(false);
    }
  }
  function create(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const result = await api<{ id: string; key: string }>("/api-keys", {
        method: "POST",
        body: { label: label.trim() },
      });
      setSecret(result);
      setLabel("");
      await keys.mutate();
    });
  }
  function revoke(id: string, name: string, isKey: boolean) {
    return (
      <Button
        disabled={busy}
        variant="outline"
        size="sm"
        aria-label={"Revoke " + name}
        onClick={() =>
          run(async () => {
            await api(
              (isKey ? "/api-keys/" : "/oauth/grants/") +
                encodeURIComponent(id),
              { method: "DELETE" },
            );
            if (isKey && secret?.id === id) setSecret(undefined);
            if (isKey) await keys.mutate();
            else await grants.mutate();
          })
        }
      >
        Revoke
      </Button>
    );
  }
  const active = keys.data?.items.filter((key) => !key.revoked_at);
  return (
    <>
      <Section title="Personal API keys">
        <p className="text-foreground/75">
          Anyone with a key can spend your credits. Keep it private.
        </p>
        <form
          onSubmit={create}
          className="flex flex-wrap gap-2"
        >
          <Input
            className="min-w-32 flex-1 border-white/25"
            aria-label="Key label"
            placeholder="Key label"
            required
            maxLength={64}
            value={label}
            onChange={(event) => setLabel(event.target.value)}
          />
          <Button disabled={busy || !label.trim() || !!secret}>
            <KeyRound />
            Create key
          </Button>
        </form>
        {secret && (
          <>
            <p className="text-muted-foreground">
              Save your key now. It’s only shown once.
            </p>
            <Snippet
              text={secret.key}
              label="Copy key"
            />
            <Button
              variant="outline"
              onClick={() => setSecret(undefined)}
            >
              Done
            </Button>
          </>
        )}
        <Notice error={keys.error} />
        {active?.length === 0 && <p>No active keys.</p>}
        {active?.map((key) => (
          <div
            key={key.id}
            className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3"
          >
            <div className="break-all">
              {key.label}
              <p className="text-foreground/70 text-xs">
                {key.prefix}… ·{" "}
                {key.last_used_at
                  ? "Last used " + dateLabel(key.last_used_at)
                  : "Never used"}
              </p>
            </div>
            {revoke(key.id, key.label, true)}
          </div>
        ))}
      </Section>
      <Notice error={failure} />
      <Section title="Connected agents">
        <Notice error={grants.error} />
        {grants.data?.items.length === 0 && <p>No OAuth connections yet.</p>}
        {grants.data?.items.map((grant) => (
          <div
            key={grant.id}
            className="flex flex-wrap items-center justify-between gap-3"
          >
            <div className="break-all">
              {grant.client_name}
              <p className="text-foreground/70 text-xs">
                {grant.scopes.join(", ")} · {dateLabel(grant.created_at)}
              </p>
            </div>
            {revoke(grant.id, grant.client_name, false)}
          </div>
        ))}
      </Section>
    </>
  );
}
export default function Page() {
  return (
    <Dashboard>
      <h1 className="text-3xl font-semibold tracking-tight">
        Connect an agent
      </h1>
      <p>
        Give your agent better health knowledge. Connect Root Cause by signing
        in or with an API key.
      </p>
      <Setup />
      <RequireSignIn>
        <Credentials />
      </RequireSignIn>
    </Dashboard>
  );
}
