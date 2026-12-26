import { useTitle } from "../components/ui";

export function Missing() {
  useTitle("Page not found");
  return (
    <main class="wide empty">
      <h1>There's nothing here</h1>
      <p>The theme or person may have been removed, or the address is wrong.</p>
      <a class="button main" href="/">Browse themes</a>
    </main>
  );
}
