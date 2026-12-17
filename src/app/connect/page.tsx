"use client";
import { useState, type FormEvent } from "react";
import { Copy, Download, ExternalLink, KeyRound } from "lucide-react";
import useSWR from "swr";
import { Dashboard, Section, Notice, dateLabel } from "@/components/dashboard";
import { RequireSignIn } from "@/providers/Account";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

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
const serverConfig = (field: string) =>
  JSON.stringify(
    { mcpServers: { "root-cause": { [field]: endpoint } } },
    null,
    2,
  );
// Claude's documented link: opens "Add custom connector" with these fields filled in.
const addToClaude =
  "https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=" +
  encodeURIComponent("Root Cause") +
  "&connectorUrl=" +
  encodeURIComponent(endpoint);
const remote: Record<string, [string, string]> = {
  Claude: [
    "Add Root Cause to Claude, then sign in and approve. Claude will research health questions with Root Cause on the web, desktop and mobile apps.",
    endpoint,
  ],
  Antigravity: [
    "Merge this entry into mcp_config.json and refresh your MCP servers.",
    serverConfig("serverUrl"),
  ],
  ChatGPT: [
    "With developer mode enabled, create an app in Settings → Apps. Choose OAuth and use this MCP server URL.",
    endpoint,
  ],
  Cursor: [
    "Merge this into .cursor/mcp.json and enable Root Cause in your MCP settings.",
    serverConfig("url"),
  ],
};
const scripts: Record<string, string> = {
  Hermes:
    "Install SKILL.md in your agent’s skills directory and give Hermes the API key through its environment.",
  "Grok Bot":
    "Add this POST request to your bot’s health question handler and set the key in the bot’s environment.",
  Muse: "Configure an HTTP action in your Muse workflow using this example. Keep the key in the workflow’s secrets.",
  REST: "Run these requests in your terminal with the key in your environment.",
};

function Setup() {
  const [client, setClient] = useState("Claude");
  const [guide, config] = remote[client] ?? [];
  const example = `curl -sS ${origin}/v1/ask \\
  -H "Authorization: Bearer $ROOT_CAUSE_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"question":"What is magnesium?"}'

curl -sS ${origin}/v1/balance \\
  -H "Authorization: Bearer $ROOT_CAUSE_API_KEY"`;
  if (!origin)
    return <Notice error="The agent server URL is not configured." />;
  return (
    <Section title="Choose an agent">
      <div className="flex flex-wrap gap-2">
        {[...Object.keys(remote), ...Object.keys(scripts)].map((name) => (
          <Button
            key={name}
            size="sm"
            aria-pressed={client === name}
            variant={client === name ? "default" : "outline"}
            onClick={() => setClient(name)}
          >
            {name}
          </Button>
        ))}
      </div>
      <p>{guide ?? scripts[client]}</p>
      {client === "Claude" && (
        <>
          <Button
            size="lg"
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
          <p className="text-foreground/80">
            Or choose Add custom connector in Claude and paste this URL:
          </p>
        </>
      )}
      {!config && (
        <p>
          Create a personal key below and store it as{" "}
          <code className="break-all">ROOT_CAUSE_API_KEY</code>.
        </p>
      )}
      <Snippet
        key={client}
        text={config ?? example}
        label={client === "Claude" ? "Copy URL" : undefined}
      />
      {client === "Claude" && (
        <>
          <p className="text-foreground/80">In Claude Code, run:</p>
          <Snippet
            text={"claude mcp add --transport http root-cause " + endpoint}
            label="Copy command"
          />
        </>
      )}
      {config ? (
        <div className="text-foreground/80 space-y-2 break-words">
          <p>
            Sign in when prompted and review the permissions. The agent can use{" "}
            <code>ask_root_cause</code> and <code>get_balance</code>.
          </p>
          <p>
            MCP server · <code>{endpoint}</code>
          </p>
          <p>
            OAuth authorization · <code>{origin}/oauth/authorize</code>
          </p>
        </div>
      ) : (
        <p>
          For follow-ups, send the returned <code>conversation_id</code>. Add{" "}
          <code>&quot;include_trace&quot;: true</code> for research details.
        </p>
      )}
      {!config && (
        <Button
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
        Use your Root Cause credits for research in your favorite agent. Add
        Root Cause to Claude in one click, connect another MCP client, or call
        the REST API with a personal key.
      </p>
      <Setup />
      <RequireSignIn>
        <Credentials />
      </RequireSignIn>
    </Dashboard>
  );
}
