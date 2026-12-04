// @vitest-environment jsdom
//
// Component-level tests for the API token manager: the one-time plaintext
// reveal, the minted payload, and the two-step revoke. The token API itself is
// covered by the route tests; these pin the UI behaviour an operator sees.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiTokensManager, type ApiTokenRow } from "@/components/api-tokens-manager";
import { bodyOf, routerRefresh, stubFetch } from "./render-helpers";

vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, useRouter: () => ({ refresh: routerRefresh, push: vi.fn(), replace: vi.fn() }) };
});

const PLAINTEXT = `gid_${"a".repeat(40)}`;

function makeToken(overrides: Partial<ApiTokenRow> & { id: number; name: string }): ApiTokenRow {
  return {
    scope: "read",
    createdAt: "2026-10-01T09:00:00.000Z",
    lastUsedAt: null,
    expiresAt: null,
    revokedAt: null,
    active: true,
    ...overrides,
  };
}

beforeEach(() => {
  routerRefresh.mockClear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ApiTokensManager minting", () => {
  it("keeps the submit button disabled until the name is long enough", () => {
    render(<ApiTokensManager initialTokens={[]} />);
    const submit = screen.getByRole("button", { name: "Create token" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Token name"), { target: { value: "ab" } });
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Token name"), { target: { value: "Claude" } });
    expect(submit.disabled).toBe(false);
  });

  it("posts the name, scope and expiry, then shows the plaintext exactly once", async () => {
    const { calls } = stubFetch({
      body: {
        token: makeToken({ id: 5, name: "Claude Desktop" }),
        plaintext: PLAINTEXT,
        warning: "Copy this token now. It cannot be retrieved again.",
      },
    });
    const user = userEvent.setup();
    render(<ApiTokensManager initialTokens={[]} />);

    await user.type(screen.getByLabelText("Token name"), "Claude Desktop");
    await user.selectOptions(screen.getByLabelText("Scope"), "write");
    fireEvent.change(screen.getByLabelText("Expires (optional)"), {
      target: { value: "2027-01-01T10:00" },
    });
    await user.click(screen.getByRole("button", { name: "Create token" }));

    await waitFor(() => expect(calls[0]?.init?.method).toBe("POST"));
    expect(calls[0]?.url).toBe("/api/tokens");
    const body = bodyOf(calls[0]);
    expect(body).toMatchObject({ name: "Claude Desktop", scope: "write" });
    expect(String(body?.expiresAt)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);

    const reveal = (await screen.findByLabelText("New API token")) as HTMLInputElement;
    expect(reveal.value).toBe(PLAINTEXT);
    expect(screen.getByText("New token — copy it now")).toBeTruthy();
    expect(screen.getByText("Claude Desktop")).toBeTruthy();
    expect((screen.getByLabelText("Token name") as HTMLInputElement).value).toBe("");

    await user.click(screen.getByRole("button", { name: "I have saved it" }));
    expect(screen.queryByLabelText("New API token")).toBeNull();
    expect(screen.queryByText(PLAINTEXT)).toBeNull();
  });

  it("keeps the form values and announces the failure when minting is refused", async () => {
    stubFetch({ status: 400, body: { error: "expiresAt must be in the future." } });
    const user = userEvent.setup();
    render(<ApiTokensManager initialTokens={[]} />);
    await user.type(screen.getByLabelText("Token name"), "Claude Desktop");
    await user.click(screen.getByRole("button", { name: "Create token" }));

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("expiresAt must be in the future.")).toBeTruthy();
    expect((screen.getByLabelText("Token name") as HTMLInputElement).value).toBe("Claude Desktop");
    expect(screen.queryByLabelText("New API token")).toBeNull();
  });
});

describe("ApiTokensManager revoke", () => {
  const active = makeToken({ id: 7, name: "CI runner" });

  it("asks for confirmation before sending anything", async () => {
    const { calls } = stubFetch({ body: { token: { ...active, revokedAt: "2026-10-20T12:00:00.000Z", active: false } } });
    const user = userEvent.setup();
    render(<ApiTokensManager initialTokens={[active]} />);

    await user.click(screen.getByRole("button", { name: "Revoke" }));
    expect(screen.getByText(/Revoke “CI runner”\?/)).toBeTruthy();
    expect(calls).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: "Keep it" }));
    expect(screen.queryByText(/Revoke “CI runner”\?/)).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it("revokes through DELETE and marks the row as revoked", async () => {
    const { calls } = stubFetch({
      body: { token: { ...active, revokedAt: "2026-10-20T12:00:00.000Z", active: false } },
    });
    const user = userEvent.setup();
    render(<ApiTokensManager initialTokens={[active]} />);

    await user.click(screen.getByRole("button", { name: "Revoke" }));
    await user.click(screen.getByRole("button", { name: "Yes, revoke" }));

    await waitFor(() => expect(calls[0]?.init?.method).toBe("DELETE"));
    expect(calls[0]?.url).toBe("/api/tokens?id=7");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Revoke" })).toBeNull());
    expect(screen.getByText("Revoked", { selector: "span" })).toBeTruthy();
  });

  it("shows expired and revoked tokens without a revoke affordance", () => {
    render(
      <ApiTokensManager
        initialTokens={[
          makeToken({
            id: 8,
            name: "Old reader",
            expiresAt: "2026-01-01T00:00:00.000Z",
            active: false,
          }),
          makeToken({
            id: 9,
            name: "Retired writer",
            scope: "write",
            revokedAt: "2026-02-01T00:00:00.000Z",
            active: false,
          }),
        ]}
      />,
    );
    expect(screen.getByText("Expired")).toBeTruthy();
    expect(screen.getByText("Revoked", { selector: "span" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Revoke" })).toBeNull();
    expect(screen.getByText("0 active of 2 total.")).toBeTruthy();
  });
});
