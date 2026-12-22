"use client";

import { Button } from "@/components/ui/button";

export default function ClosetError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto grid max-w-lg gap-4 px-5 py-24">
      <h1 className="text-4xl font-light">The closet couldn’t load</h1>
      <p className="text-muted-foreground">
        Usually this means the database isn’t running. Start it with <code className="font-mono text-sm">docker compose up -d</code>,
        then try again.
      </p>
      <div>
        <Button onClick={reset}>Try again</Button>
      </div>
    </div>
  );
}
