// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import { render, screen, waitFor } from "@testing-library/react";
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
          hostKey: "host_key_1234567890123456789012",
        }),
      }),
    );

    render(<HomeShell />);
    await userEvent.click(screen.getByRole("button", { name: /create private/i }));

    expect(await screen.findByText("Room link")).toBeInTheDocument();
    expect(screen.getByText("Room key")).toBeInTheDocument();
    // The creator opens the room as its host.
    expect(screen.getByRole("link", { name: /open room as host/i })).toHaveAttribute(
      "href",
      "/room/room_123456#key=key_123456789012345&host=host_key_1234567890123456789012",
    );
    // The guest link and key never carry the host key.
    expect(screen.queryByText(/host_key_/)).not.toBeInTheDocument();
  });

  it("copies a host link, and a plain link with key without the host key", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          roomId: "room_123456",
          roomKey: "key_123456789012345",
          hostKey: "host_key_1234567890123456789012",
        }),
      }),
    );

    render(<HomeShell />);
    await userEvent.click(screen.getByRole("button", { name: /create private/i }));
    await userEvent.click(screen.getByRole("button", { name: /copy host link/i }));
    expect(writeText).toHaveBeenLastCalledWith(
      expect.stringMatching(
        /\/room\/room_123456#key=key_123456789012345&host=host_key_1234567890123456789012$/,
      ),
    );
    await userEvent.click(screen.getByRole("button", { name: /copy link with key/i }));
    expect(writeText).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/room\/room_123456#key=key_123456789012345$/),
    );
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
      await screen.findByRole("button", { name: /copy link with key/i }),
    );

    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/room/room_123456#key=key_123456789012345`,
    );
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
