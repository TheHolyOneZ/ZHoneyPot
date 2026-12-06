import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Page";

export function NotFound() {
  return (
    <EmptyState
      title="There's nothing at this address"
      action={
        <Link to="/">
          <Button variant="primary">Go to Overview</Button>
        </Link>
      }
    >
      The page may have moved in an update. Everything ZHoneyPot does is reachable from the sidebar.
    </EmptyState>
  );
}
