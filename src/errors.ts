/**
 * Typed error hierarchy for @clawcombinator/bridge.
 */

export class BridgeError extends Error {
  override readonly cause?: unknown;
  constructor(
    message: string,
    public readonly code: string,
    cause?: unknown,
  ) {
    super(message);
    this.name = "BridgeError";
    this.cause = cause;
  }
}

/** Thrown when no valid route can be found between source and destination. */
export class BridgeRouteError extends BridgeError {
  constructor(message: string, cause?: unknown) {
    super(message, "ROUTE_ERROR", cause);
    this.name = "BridgeRouteError";
  }
}

/** Thrown when transaction signing or broadcasting fails. */
export class BridgeExecutionError extends BridgeError {
  constructor(message: string, cause?: unknown) {
    super(message, "EXECUTION_ERROR", cause);
    this.name = "BridgeExecutionError";
  }
}

/** Thrown when polling exceeds the configured timeout. */
export class BridgeTimeoutError extends BridgeError {
  constructor(message: string, cause?: unknown) {
    super(message, "TIMEOUT_ERROR", cause);
    this.name = "BridgeTimeoutError";
  }
}

/** Thrown when the status API returns an error or unexpected shape. */
export class BridgeStatusError extends BridgeError {
  constructor(message: string, cause?: unknown) {
    super(message, "STATUS_ERROR", cause);
    this.name = "BridgeStatusError";
  }
}

/** Thrown when wallet balance is insufficient to cover the bridge + fees. */
export class BridgeBalanceError extends BridgeError {
  constructor(message: string, cause?: unknown) {
    super(message, "BALANCE_ERROR", cause);
    this.name = "BridgeBalanceError";
  }
}

/**
 * Thrown when a provider is unavailable due to missing configuration.
 * The Squid provider throws this when SQUID_INTEGRATOR_ID is absent.
 */
export class BridgeProviderUnavailableError extends BridgeError {
  constructor(message: string, cause?: unknown) {
    super(message, "PROVIDER_UNAVAILABLE", cause);
    this.name = "BridgeProviderUnavailableError";
  }
}
