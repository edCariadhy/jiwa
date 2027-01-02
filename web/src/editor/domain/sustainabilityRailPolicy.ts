import { BaseSpec } from "./specifications";

export const SUSTAINABILITY_RAIL_MIN_WIDTH_PX = 1280;
export const SUSTAINABILITY_RAIL_MAX_TITLE_CHARS = 60;
export const SUSTAINABILITY_RAIL_MAX_BODY_CHARS = 140;
export const SUSTAINABILITY_RAIL_MAX_CTA_CHARS = 32;

export const FORBIDDEN_AD_HOST_TOKENS: readonly string[] = Object.freeze([
  "googlesyndication",
  "doubleclick",
  "pagead2",
  "googleadservices",
  "adservice",
]);

export interface SustainabilityRailEligibilityInput {
  readonly viewportWidth: number;
  readonly posture: "arrange" | "rehearse";
  readonly hasScore: boolean;
  readonly isSharedRehearsalLink: boolean;
}

export interface SustainabilityRailSponsorConfig {
  readonly title: string;
  readonly body: string;
  readonly ctaLabel: string;
  readonly ctaUrl: string;
}

export interface ResolvedSponsorCard {
  readonly source: "static-offline" | "runtime-validated";
  readonly title: string;
  readonly body: string;
  readonly ctaLabel: string;
  readonly ctaUrl: string;
}

export type SustainabilityRailDecision =
  | { readonly eligible: false; readonly card: null }
  | { readonly eligible: true; readonly card: ResolvedSponsorCard };

export type SponsorUrlParseResult =
  | { readonly ok: true; readonly value: SponsorUrlVO }
  | { readonly ok: false; readonly reason: string };

const DEFAULT_OFFLINE_CARD_DTO: ResolvedSponsorCard = Object.freeze({
  source: "static-offline",
  title: "Support jiwa",
  body: "Open-source choral studio built for choirs. Help sustain independent development.",
  ctaLabel: "Sponsor on GitHub",
  ctaUrl: "https://github.com/sponsors/edCariadhy",
});

function hasForbiddenAdHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return FORBIDDEN_AD_HOST_TOKENS.some((token) => lower.includes(token));
}

function normalizeBoundedText(raw: unknown, maxChars: number): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > maxChars) return null;
  return trimmed;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * Immutable Value Object enforcing https:-only, credential-free, non-ad-network sponsor URLs.
 */
export class SponsorUrlVO {
  private readonly parsed: URL;

  private constructor(parsed: URL) {
    this.parsed = parsed;
    Object.freeze(this);
  }

  public static parse(rawUrl: unknown): SponsorUrlParseResult {
    if (typeof rawUrl !== "string") return { ok: false, reason: "url must be a string" };
    const trimmed = rawUrl.trim();
    if (trimmed.length === 0) return { ok: false, reason: "url must not be empty" };

    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      return { ok: false, reason: "url is malformed" };
    }

    if (parsed.protocol !== "https:") return { ok: false, reason: "url must use https:" };
    if (parsed.hostname.length === 0) return { ok: false, reason: "url hostname is empty" };
    if (parsed.username !== "" || parsed.password !== "") {
      return { ok: false, reason: "url must not embed credentials" };
    }
    if (hasForbiddenAdHost(parsed.hostname)) {
      return { ok: false, reason: "url host is forbidden" };
    }

    return { ok: true, value: new SponsorUrlVO(parsed) };
  }

  public href(): string {
    return this.parsed.href;
  }

  public hostname(): string {
    return this.parsed.hostname.toLowerCase();
  }

  public equals(other: SponsorUrlVO): boolean {
    return this.parsed.href === other.parsed.href;
  }
}

/**
 * Immutable Value Object encapsulating fail-closed sponsor card copy and offline fallback.
 */
export class SponsorCardVO {
  private static readonly OFFLINE_DEFAULT = new SponsorCardVO(DEFAULT_OFFLINE_CARD_DTO);
  private readonly dto: ResolvedSponsorCard;

  private constructor(dto: ResolvedSponsorCard) {
    this.dto = Object.freeze({ ...dto });
    Object.freeze(this);
  }

  public static defaultOffline(): SponsorCardVO {
    return SponsorCardVO.OFFLINE_DEFAULT;
  }

  public static fromRuntimeConfig(config?: SustainabilityRailSponsorConfig | null): SponsorCardVO {
    if (!isPlainRecord(config)) return SponsorCardVO.OFFLINE_DEFAULT;

    const title = normalizeBoundedText(config.title, SUSTAINABILITY_RAIL_MAX_TITLE_CHARS);
    const body = normalizeBoundedText(config.body, SUSTAINABILITY_RAIL_MAX_BODY_CHARS);
    const ctaLabel = normalizeBoundedText(config.ctaLabel, SUSTAINABILITY_RAIL_MAX_CTA_CHARS);
    const parsedUrl = SponsorUrlVO.parse(config.ctaUrl);

    if (!title || !body || !ctaLabel || !parsedUrl.ok) {
      return SponsorCardVO.OFFLINE_DEFAULT;
    }

    return new SponsorCardVO({
      source: "runtime-validated",
      title,
      body,
      ctaLabel,
      ctaUrl: parsedUrl.value.href(),
    });
  }

  public isRuntimeValidated(): boolean {
    return this.dto.source === "runtime-validated";
  }

  public equals(other: SponsorCardVO | null): boolean {
    if (!other) return false;
    return (
      this.dto.source === other.dto.source &&
      this.dto.title === other.dto.title &&
      this.dto.body === other.dto.body &&
      this.dto.ctaLabel === other.dto.ctaLabel &&
      this.dto.ctaUrl === other.dto.ctaUrl
    );
  }

  public toDTO(): ResolvedSponsorCard {
    return this.dto;
  }
}

export class IsDesktopViewportWidthSpec extends BaseSpec<number> {
  public isSatisfiedBy(width: number): boolean {
    return Number.isFinite(width) && width >= SUSTAINABILITY_RAIL_MIN_WIDTH_PX;
  }
}

export class IsSustainabilityRailEligibleSpec extends BaseSpec<SustainabilityRailEligibilityInput> {
  private readonly widthSpec = new IsDesktopViewportWidthSpec();

  public isSatisfiedBy(input: SustainabilityRailEligibilityInput): boolean {
    return (
      this.widthSpec.isSatisfiedBy(input.viewportWidth) &&
      input.posture === "arrange" &&
      input.hasScore === true &&
      input.isSharedRehearsalLink === false
    );
  }
}

export class IsSafeSponsorUrlSpec extends BaseSpec<string> {
  public isSatisfiedBy(rawUrl: string): boolean {
    return SponsorUrlVO.parse(rawUrl).ok;
  }
}

const ELIGIBLE_SPEC = new IsSustainabilityRailEligibleSpec();

/**
 * Pure zero-DOM policy facade evaluating desktop sustainability rail eligibility and sponsor cards.
 */
export class SustainabilityRailPolicy {
  public static evaluateEligibility(input: SustainabilityRailEligibilityInput): boolean {
    return ELIGIBLE_SPEC.isSatisfiedBy(input);
  }

  public static resolveSponsorCard(config?: SustainabilityRailSponsorConfig | null): ResolvedSponsorCard {
    return SponsorCardVO.fromRuntimeConfig(config).toDTO();
  }

  public static evaluateRailDecision(
    input: SustainabilityRailEligibilityInput,
    config?: SustainabilityRailSponsorConfig | null,
  ): SustainabilityRailDecision {
    if (!SustainabilityRailPolicy.evaluateEligibility(input)) {
      return { eligible: false, card: null };
    }
    return {
      eligible: true,
      card: SustainabilityRailPolicy.resolveSponsorCard(config),
    };
  }
}
