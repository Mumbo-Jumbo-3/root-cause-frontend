import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { PromptBox } from "@/components/prompt-box";
import { MarkdownText } from "@/components/thread/markdown-text";
import { fetchNutrient } from "@/lib/content";

interface PageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const nutrient = await fetchNutrient(slug);
  if (!nutrient) return { title: "Not Found | Root Cause" };

  return {
    title: `${nutrient.name} Nutrients | Root Cause`,
  };
}

export default async function NutrientPage({ params }: PageProps) {
  const { slug } = await params;
  const nutrient = await fetchNutrient(slug);
  if (!nutrient) notFound();

  return (
    <AppShell mainClassName="overflow-y-auto">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 pt-14 pb-8 sm:pt-8">
        <section className="flex flex-col gap-4">
          <h1 className="text-3xl font-semibold tracking-tight">
            {nutrient.name}
          </h1>

          <PromptBox prompt={nutrient.prompt} />
        </section>

        <article className="prose-sm">
          <MarkdownText>{nutrient.response_markdown}</MarkdownText>
        </article>
      </div>
    </AppShell>
  );
}
