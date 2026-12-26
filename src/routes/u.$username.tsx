import { createFileRoute, redirect } from "@tanstack/react-router";

// Legacy /u/:username URLs redirect cleanly to the canonical /:username profile link.
export const Route = createFileRoute("/u/$username")({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/$username",
      params: { username: params.username },
      replace: true,
    });
  },
});
