"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardFooter,
} from "@/components/ui/card";
import type { FeaturedQueryMeta } from "@/lib/content";

export function FeaturedCard({ meta }: { meta: FeaturedQueryMeta }) {
  return (
    <Link href={`/featured/${meta.slug}`} className="block h-full">
      <motion.div
        className="h-full"
        whileHover={{ y: -2 }}
        transition={{ type: "spring", stiffness: 400, damping: 25 }}
      >
        <Card className="group h-full min-h-40 cursor-pointer border-2 border-gray-500 bg-card/50 py-4 shadow-none transition-colors hover:border-primary hover:bg-card">
          <CardHeader className="gap-1.5 px-4 text-left">
            <CardTitle className="text-base font-medium leading-snug text-muted-foreground group-hover:text-foreground">
              {meta.query}
            </CardTitle>
            <CardDescription className="text-sm text-gray-300">
              {meta.description}
            </CardDescription>
          </CardHeader>
          <CardFooter className="mt-auto justify-start px-4 pt-0">
            <span className="flex items-center gap-1 text-sm text-primary">
              View <ArrowRight className="size-3.5" />
            </span>
          </CardFooter>
        </Card>
      </motion.div>
    </Link>
  );
}
