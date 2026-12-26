// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { HomeShell } from "./home-shell";
import { RoomShell } from "./room-shell";

describe("room UI", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("creates a private room and exposes separate link and key", async () => {
    Object.assign(navigator, {
      clipboard: {
        writeText: vi.fn().mockResolvedValue(undefined),
      },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          roomId: "room_123456",
          roomKey: "key_123456789012345",
        }),
      }),
    );

    render(<HomeShell />);
    await userEvent.click(screen.getByRole("button", { name: /create private/i }));

    expect(await screen.findByText("Room link")).toBeInTheDocument();
    expect(screen.getByText("Room key")).toBeInTheDocument();
    // Nobody gets a special host link: whoever joins first is host.
    expect(screen.getByRole("link", { name: /^open room$/i })).toHaveAttribute(
      "href",
      "/room/room_123456#key=key_123456789012345",
    );
    expect(screen.queryByRole("button", { name: /host link/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /as host/i })).not.toBeInTheDocument();
  });

  it("tells assistive technology which room action is selected", async () => {
    render(<HomeShell />);
    const actions = screen.getByRole("group", { name: "Room actions" });
    const create = within(actions).getByRole("button", { name: "Create" });
    const join = within(actions).getByRole("button", { name: "Join" });
    expect(create).toHaveAttribute("aria-pressed", "true");
    expect(join).toHaveAttribute("aria-pressed", "false");

    await userEvent.click(join);
    expect(create).toHaveAttribute("aria-pressed", "false");
    expect(join).toHaveAttribute("aria-pressed", "true");
  });

  it("shows how many rooms and people are live, and hides it when unavailable", async () => {
    // jsdom reports a hidden page; the count only refreshes while visible.
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible",
    });
    try {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce({ ok: true, json: async () => ({ rooms: 2, people: 5 }) });
      vi.stubGlobal("fetch", fetchMock);

      const { unmount } = render(<HomeShell />);
      expect(await screen.findByText("2 rooms · 5 people live now")).toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledWith("/api/stats", { cache: "no-store" });
      unmount();

      fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({}) });
      render(<HomeShell />);
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
      expect(screen.queryByText(/live now|rooms open/i)).not.toBeInTheDocument();
    } finally {
      // Back to the prototype's getter.
      delete (document as { visibilityState?: unknown }).visibilityState;
    }
  });

  it("drops the host part of an old host link pasted into Join", async () => {
    const assign = vi.fn();
    const original = window.location;
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...original, set href(value: string) { assign(value); } },
    });
    try {
      render(<HomeShell />);
      await userEvent.click(screen.getByRole("button", { name: /^join$/i }));
      await userEvent.type(
        screen.getByLabelText(/room link/i),
        "https://voice.example/room/room_123456#key=key_123456789012345&host=old_host_key",
      );
      await userEvent.click(screen.getByRole("button", { name: /join room/i }));

      expect(assign).toHaveBeenCalledWith("/room/room_123456#key=key_123456789012345");
    } finally {
      Object.defineProperty(window, "location", { configurable: true, value: original });
    }
  });

  it("copies a link that carries the key in the fragment", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          roomId: "room_123456",
          roomKey: "key_123456789012345",
        }),
      }),
    );

    render(<HomeShell />);
    await userEvent.click(screen.getByRole("button", { name: /create private/i }));
    await userEvent.click(
      await screen.findByRole("button", { name: /copy invite/i }),
    );

    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/room/room_123456#key=key_123456789012345`,
    );
  });

  it("shows the separate link and key when copying is not possible", async () => {
    Object.assign(navigator, {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ roomId: "room_123456", roomKey: "key_123456789012345" }),
      }),
    );

    render(<HomeShell />);
    await userEvent.click(screen.getByRole("button", { name: /create private/i }));
    const separate = (await screen.findByText(/link and key separately/i)).closest("details");
    expect(separate).not.toHaveAttribute("open");
    await userEvent.click(screen.getByRole("button", { name: /copy invite/i }));

    expect(await screen.findByText(/couldn't copy/i)).toBeInTheDocument();
    expect(separate).toHaveAttribute("open");
  });

  it("joins from a pasted link that already carries the key", async () => {
    const assign = vi.fn();
    const original = window.location;
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...original, set href(value: string) { assign(value); } },
    });
    try {
      render(<HomeShell />);
      await userEvent.click(screen.getByRole("button", { name: /^join$/i }));
      await userEvent.type(
        screen.getByLabelText(/room link/i),
        `${window.location.origin}/room/room_123456#key=key_123456789012345`,
      );
      await userEvent.click(screen.getByRole("button", { name: /join room/i }));

      expect(assign).toHaveBeenCalledWith("/room/room_123456#key=key_123456789012345");
    } finally {
      Object.defineProperty(window, "location", { configurable: true, value: original });
    }
  });

  it("asks for the key when the pasted link has none", async () => {
    render(<HomeShell />);
    await userEvent.click(screen.getByRole("button", { name: /^join$/i }));
    await userEvent.type(
      screen.getByLabelText(/room link/i),
      "https://voice.example/room/room_123456",
    );
    await userEvent.click(screen.getByRole("button", { name: /join room/i }));

    expect(screen.getByText("Paste the room key before joining.")).toBeInTheDocument();
  });

  it("pre-fills the room key from the URL fragment", async () => {
    window.history.replaceState(null, "", "/room/room_123456#key=key_123456789012345");
    render(<RoomShell roomId="room_123456" />);

    await waitFor(() =>
      expect(screen.getByLabelText(/room key/i)).toHaveValue("key_123456789012345"),
    );
    expect(window.location.hash).toBe("");
  });

  it("requires a room key, but not a display name, before joining", async () => {
    render(<RoomShell roomId="room_123456" />);

    expect(screen.getByRole("heading", { name: /join private room/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/display name/i)).not.toBeRequired();
    expect(screen.getByLabelText(/room key/i)).toBeRequired();
  });

  it("submits join details to the token endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Missing test LiveKit server." }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<RoomShell roomId="room_123456" />);
    await userEvent.type(screen.getByLabelText(/display name/i), "Ada");
    await userEvent.type(screen.getByLabelText(/room key/i), "key_123456789012345");
    await userEvent.click(screen.getByRole("button", { name: /join room/i }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      "/api/livekit-token",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          roomId: "room_123456",
          roomKey: "key_123456789012345",
          displayName: "Ada",
        }),
      }),
    ));
  });
});

describe("home footer", () => {
  it("links the MIT license and the public source code in the header and footer", () => {
    render(<HomeShell />);
    expect(screen.getByRole("link", { name: "MIT License" })).toHaveAttribute(
      "href",
      "https://github.com/CSharpForge/VibeVoice/blob/main/LICENSE",
    );
    for (const link of screen.getAllByRole("link", { name: "Source code on GitHub" })) {
      expect(link).toHaveAttribute("href", "https://github.com/CSharpForge/VibeVoice");
    }
    expect(screen.getAllByRole("link", { name: "Source code on GitHub" })).toHaveLength(2);
  });
});
