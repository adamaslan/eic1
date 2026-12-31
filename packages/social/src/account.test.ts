import { toSocialError } from "./account";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SocialError } from "./client";
import { createAccountClient } from "./account";

// Supabase is faked at the module boundary: no network, no storage.
const fake = vi.hoisted(() => ({
  createClient: vi.fn(),
  rpc: vi.fn(),
  getSession: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({ createClient: fake.createClient }));

function fakeSupabase(me = "me-id") {
  fake.getSession.mockResolvedValue({ data: { session: { user: { id: me, email: "me@example.test" } } }, error: null });
  fake.rpc.mockImplementation(async (name: string) => {
    if (name === "find_username") return { data: [{ user_id: me }], error: null };
    return { data: "pending", error: null };
  });
  return { auth: { getSession: fake.getSession }, rpc: fake.rpc, from: vi.fn() };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("addByUsername", () => {
  it("refuses your own username without sending a connection request", async () => {
    fake.createClient.mockReturnValue(fakeSupabase("me-id"));
    const client = createAccountClient("https://example.test", "publishable");
    const error = await client.addByUsername("myself").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SocialError);
    expect(error).toMatchObject({ code: "blocked", message: "That's your own username." });
    expect(fake.rpc).not.toHaveBeenCalledWith("request_connection", expect.anything());
  });

  it("still requests a connection to someone else", async () => {
    fake.createClient.mockReturnValue(fakeSupabase("me-id"));
    fake.rpc.mockImplementation(async (name: string) => ({ data: name === "find_username" ? [{ user_id: "other-id" }] : "pending", error: null }));
    const client = createAccountClient("https://example.test", "publishable");
    await expect(client.addByUsername("friend")).resolves.toBe("pending");
    expect(fake.rpc).toHaveBeenCalledWith("request_connection", { target: "other-id" });
  });
});

describe("account library load", () => {
  it("a failed load is retried by the next call instead of being remembered", async () => {
    fake.createClient
      .mockImplementationOnce(() => { throw new Error("storage blocked"); })
      .mockReturnValue(fakeSupabase("me-id"));
    const client = createAccountClient("https://example.test", "publishable");
    await expect(client.user()).rejects.toThrow("storage blocked");
    await expect(client.user()).resolves.toEqual({ id: "me-id", email: "me@example.test" });
    expect(fake.createClient).toHaveBeenCalledTimes(2);
  });

  it("concurrent calls share one load while it is pending", async () => {
    fake.createClient.mockReturnValue(fakeSupabase("me-id"));
    const client = createAccountClient("https://example.test", "publishable");
    await Promise.all([client.user(), client.user(), client.user()]);
    expect(fake.createClient).toHaveBeenCalledTimes(1);
  });
});

describe("a second device creating the same profile", () => {
  it("says the account already has a username instead of blaming the network", () => {
    const error = toSocialError({ code: "23505", message: 'duplicate key value violates unique constraint "profiles_pkey"' });
    expect(error.code).toBe("profile_exists");
  });
});
