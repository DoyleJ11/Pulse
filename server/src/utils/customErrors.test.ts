import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { CustomError, RoomError } from "./customErrors.js";
import { errorHandler } from "./errorHandler.js";

describe("application errors", () => {
  it("keeps the HTTP status read-only", () => {
    const error = new CustomError("Unavailable", 502);
    expect(Reflect.set(error, "status", 200)).toBe(false);
    expect(error.status).toBe(502);
    expect(new CustomError("").toResponse()).toEqual({
      status: 500, message: "Internal server error",
    });
  });

  it("dispatches response formatting through the shared error handler", () => {
    const errors: CustomError[] = [
      new CustomError("Unavailable", 502),
      new RoomError("Host only", "ABC123", "changeRole", 403),
    ];
    const json = vi.fn();
    const status = vi.fn(() => ({ json }));
    for (const error of errors) {
      expect(error).toBeInstanceOf(CustomError);
      errorHandler(error, {} as Request, { status } as unknown as Response, vi.fn());
    }
    expect(status.mock.calls).toEqual([[502], [403]]);
    expect(json.mock.calls).toEqual([
      [{ status: 502, message: "Unavailable" }],
      [{ status: 403, message: "Host only", action: "changeRole" }],
    ]);
  });
});
