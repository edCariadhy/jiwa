import { describe, expect, it } from "vitest";
import {
  FORBIDDEN_AD_HOST_TOKENS,
  IsDesktopViewportWidthSpec,
  IsSafeSponsorUrlSpec,
  IsSustainabilityRailEligibleSpec,
  SponsorCardVO,
  SponsorUrlVO,
  SUSTAINABILITY_RAIL_MAX_BODY_CHARS,
  SUSTAINABILITY_RAIL_MAX_CTA_CHARS,
  SUSTAINABILITY_RAIL_MAX_TITLE_CHARS,
  SUSTAINABILITY_RAIL_MIN_WIDTH_PX,
  SustainabilityRailPolicy,
  type SustainabilityRailEligibilityInput,
  type SustainabilityRailSponsorConfig,
} from "../sustainabilityRailPolicy";

const VALID_RUNTIME_SPONSOR_CONFIG: SustainabilityRailSponsorConfig = {
  title: "Support jiwa development",
  body: "Help keep open-source choral arranging free for choirs everywhere.",
  ctaLabel: "Sponsor on GitHub",
  ctaUrl: "https://github.com/sponsors/edCariadhy",
};

const BOUNDARY_MAX_LENGTH_SPONSOR_CONFIG: SustainabilityRailSponsorConfig = {
  title: "A".repeat(60),
  body: "B".repeat(140),
  ctaLabel: "C".repeat(32),
  ctaUrl: "https://saweria.co/jiwa-choir",
};

describe("SustainabilityRailPolicy — Eligibility (AC-2)", () => {
  it("exports frozen threshold and forbidden ad-host constants", () => {
    expect(SUSTAINABILITY_RAIL_MIN_WIDTH_PX).toBe(1280);
    expect(SUSTAINABILITY_RAIL_MAX_TITLE_CHARS).toBe(60);
    expect(SUSTAINABILITY_RAIL_MAX_BODY_CHARS).toBe(140);
    expect(SUSTAINABILITY_RAIL_MAX_CTA_CHARS).toBe(32);
    expect(Object.isFrozen(FORBIDDEN_AD_HOST_TOKENS)).toBe(true);
    expect(FORBIDDEN_AD_HOST_TOKENS).toEqual([
      "googlesyndication",
      "doubleclick",
      "pagead2",
      "googleadservices",
      "adservice",
    ]);
  });

  const cases: readonly {
    readonly id: string;
    readonly input: SustainabilityRailEligibilityInput;
    readonly expected: boolean;
  }[] = [
    { id: "ELIG-01", input: { viewportWidth: 1280, posture: "arrange", hasScore: true, isSharedRehearsalLink: false }, expected: true },
    { id: "ELIG-02", input: { viewportWidth: 1440, posture: "arrange", hasScore: true, isSharedRehearsalLink: false }, expected: true },
    { id: "ELIG-03", input: { viewportWidth: 1279, posture: "arrange", hasScore: true, isSharedRehearsalLink: false }, expected: false },
    { id: "ELIG-04", input: { viewportWidth: 1279.99, posture: "arrange", hasScore: true, isSharedRehearsalLink: false }, expected: false },
    { id: "ELIG-05", input: { viewportWidth: 1200, posture: "arrange", hasScore: true, isSharedRehearsalLink: false }, expected: false },
    { id: "ELIG-06", input: { viewportWidth: 390, posture: "arrange", hasScore: true, isSharedRehearsalLink: false }, expected: false },
    { id: "ELIG-07", input: { viewportWidth: 0, posture: "arrange", hasScore: true, isSharedRehearsalLink: false }, expected: false },
    { id: "ELIG-08", input: { viewportWidth: -1440, posture: "arrange", hasScore: true, isSharedRehearsalLink: false }, expected: false },
    { id: "ELIG-09", input: { viewportWidth: Number.NaN, posture: "arrange", hasScore: true, isSharedRehearsalLink: false }, expected: false },
    { id: "ELIG-10", input: { viewportWidth: Number.POSITIVE_INFINITY, posture: "arrange", hasScore: true, isSharedRehearsalLink: false }, expected: false },
    { id: "ELIG-11", input: { viewportWidth: 1440, posture: "rehearse", hasScore: true, isSharedRehearsalLink: false }, expected: false },
    { id: "ELIG-12", input: { viewportWidth: 1440, posture: "arrange", hasScore: false, isSharedRehearsalLink: false }, expected: false },
    { id: "ELIG-13", input: { viewportWidth: 1440, posture: "arrange", hasScore: true, isSharedRehearsalLink: true }, expected: false },
    { id: "ELIG-14", input: { viewportWidth: 1440, posture: "rehearse", hasScore: false, isSharedRehearsalLink: true }, expected: false },
  ];

  for (const tc of cases) {
    it(`${tc.id}: width=${tc.input.viewportWidth}, posture=${tc.input.posture}, hasScore=${tc.input.hasScore}, shared=${tc.input.isSharedRehearsalLink} -> ${tc.expected}`, () => {
      expect(SustainabilityRailPolicy.evaluateEligibility(tc.input)).toBe(tc.expected);
    });
  }

  it("rejects negative infinity via finite desktop width spec", () => {
    const spec = new IsDesktopViewportWidthSpec();
    expect(spec.isSatisfiedBy(Number.NEGATIVE_INFINITY)).toBe(false);
    expect(spec.isSatisfiedBy(1280)).toBe(true);
    expect(spec.isSatisfiedBy(1279.99)).toBe(false);
  });

  it("supports specification composition via BaseSpec", () => {
    const eligibleSpec = new IsSustainabilityRailEligibleSpec();
    expect(
      eligibleSpec.isSatisfiedBy({
        viewportWidth: 1440,
        posture: "arrange",
        hasScore: true,
        isSharedRehearsalLink: false,
      }),
    ).toBe(true);
    expect(
      eligibleSpec.not().isSatisfiedBy({
        viewportWidth: 1440,
        posture: "rehearse",
        hasScore: true,
        isSharedRehearsalLink: false,
      }),
    ).toBe(true);
  });

  it("evaluateRailDecision returns null card when ineligible and resolved card when eligible", () => {
    expect(
      SustainabilityRailPolicy.evaluateRailDecision(
        { viewportWidth: 1200, posture: "arrange", hasScore: true, isSharedRehearsalLink: false },
        VALID_RUNTIME_SPONSOR_CONFIG,
      ),
    ).toEqual({ eligible: false, card: null });

    const eligibleDecision = SustainabilityRailPolicy.evaluateRailDecision(
      { viewportWidth: 1440, posture: "arrange", hasScore: true, isSharedRehearsalLink: false },
      VALID_RUNTIME_SPONSOR_CONFIG,
    );
    expect(eligibleDecision.eligible).toBe(true);
    if (eligibleDecision.eligible) {
      expect(eligibleDecision.card.source).toBe("runtime-validated");
      expect(eligibleDecision.card.ctaUrl).toBe("https://github.com/sponsors/edCariadhy");
    }
  });
});

describe("SustainabilityRailPolicy — Fail-Closed Sponsor Config (AC-3)", () => {
  it("falls back to offline static OSS support card when config is omitted or null", () => {
    const omitted = SustainabilityRailPolicy.resolveSponsorCard();
    const nullCfg = SustainabilityRailPolicy.resolveSponsorCard(null);
    const defaultVo = SponsorCardVO.defaultOffline();

    expect(omitted.source).toBe("static-offline");
    expect(omitted.ctaUrl).toBe("https://github.com/sponsors/edCariadhy");
    expect(omitted).toEqual(defaultVo.toDTO());
    expect(nullCfg).toEqual(omitted);
    expect(defaultVo.isRuntimeValidated()).toBe(false);
    expect(defaultVo.equals(SponsorCardVO.fromRuntimeConfig(undefined))).toBe(true);
  });

  it("accepts valid runtime sponsor config and exact max-length boundaries (60/140/32)", () => {
    const validCard = SustainabilityRailPolicy.resolveSponsorCard(VALID_RUNTIME_SPONSOR_CONFIG);
    expect(validCard).toEqual({
      source: "runtime-validated",
      ...VALID_RUNTIME_SPONSOR_CONFIG,
    });

    const trimmed = SustainabilityRailPolicy.resolveSponsorCard({
      title: `  ${VALID_RUNTIME_SPONSOR_CONFIG.title}  `,
      body: `  ${VALID_RUNTIME_SPONSOR_CONFIG.body}  `,
      ctaLabel: `  ${VALID_RUNTIME_SPONSOR_CONFIG.ctaLabel}  `,
      ctaUrl: `  ${VALID_RUNTIME_SPONSOR_CONFIG.ctaUrl}  `,
    });
    expect(trimmed).toEqual(validCard);

    const boundaryCard = SustainabilityRailPolicy.resolveSponsorCard(BOUNDARY_MAX_LENGTH_SPONSOR_CONFIG);
    expect(boundaryCard).toEqual({
      source: "runtime-validated",
      ...BOUNDARY_MAX_LENGTH_SPONSOR_CONFIG,
    });
  });

  it("SponsorUrlVO normalizes valid HTTPS URLs and compares value equality", () => {
    const a = SponsorUrlVO.parse("https://Saweria.co/jiwa-choir");
    const b = SponsorUrlVO.parse("https://saweria.co/jiwa-choir");
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    if (a.ok && b.ok) {
      expect(a.value.hostname()).toBe("saweria.co");
      expect(a.value.href()).toBe("https://saweria.co/jiwa-choir");
      expect(a.value.equals(b.value)).toBe(true);
    }

    const urlSpec = new IsSafeSponsorUrlSpec();
    expect(urlSpec.isSatisfiedBy("https://github.com/sponsors/edCariadhy")).toBe(true);
    expect(urlSpec.isSatisfiedBy("JAVASCRIPT:alert(1)")).toBe(false);
    expect(urlSpec.isSatisfiedBy("https://PAGEAD2.googlesyndication.com/x")).toBe(false);
  });

  const invalidCases: readonly {
    readonly id: string;
    readonly override: Partial<SustainabilityRailSponsorConfig>;
  }[] = [
    { id: "CFG-01", override: { ctaUrl: "http://example.com/sponsor" } },
    { id: "CFG-02", override: { ctaUrl: "javascript:alert(1)" } },
    { id: "CFG-02u", override: { ctaUrl: "JAVASCRIPT:alert(1)" } },
    { id: "CFG-03", override: { ctaUrl: "data:text/html,<script>alert(1)</script>" } },
    { id: "CFG-04", override: { ctaUrl: "blob:https://jiwa.local/abc" } },
    { id: "CFG-05", override: { ctaUrl: "vbscript:msgbox(1)" } },
    { id: "CFG-06", override: { ctaUrl: "https://user:pass@github.com/sponsors/edCariadhy" } },
    { id: "CFG-07", override: { ctaUrl: "not-a-valid-url" } },
    { id: "CFG-08", override: { ctaUrl: "https://pagead2.googlesyndication.com/pagead/js" } },
    { id: "CFG-08u", override: { ctaUrl: "https://PAGEAD2.GOOGLESYNDICATION.COM/x" } },
    { id: "CFG-09", override: { ctaUrl: "https://stats.g.doubleclick.net/r" } },
    { id: "CFG-10", override: { ctaUrl: "https://pagead2.example.test/ad" } },
    { id: "CFG-11", override: { ctaUrl: "https://www.googleadservices.com/pagead" } },
    { id: "CFG-12", override: { ctaUrl: "https://adservice.google.com/adsid" } },
    { id: "CFG-13", override: { title: "A".repeat(61) } },
    { id: "CFG-14", override: { body: "B".repeat(141) } },
    { id: "CFG-15", override: { ctaLabel: "C".repeat(33) } },
    { id: "CFG-16a", override: { title: "" } },
    { id: "CFG-16b", override: { body: "   " } },
    { id: "CFG-16c", override: { ctaLabel: "" } },
  ];

  for (const tc of invalidCases) {
    it(`${tc.id}: fails closed to offline static card without throwing`, () => {
      const candidate: SustainabilityRailSponsorConfig = {
        ...VALID_RUNTIME_SPONSOR_CONFIG,
        ...tc.override,
      };
      const resolved = SustainabilityRailPolicy.resolveSponsorCard(candidate);
      expect(resolved).toEqual(SponsorCardVO.defaultOffline().toDTO());
      expect(resolved.source).toBe("static-offline");
    });
  }

  it("CFG-17: preserves HTML-like title strictly as plain text (rendered via textContent in adapter)", () => {
    const xssTitle = "<img src=x onerror=alert(1)>";
    const resolved = SustainabilityRailPolicy.resolveSponsorCard({
      ...VALID_RUNTIME_SPONSOR_CONFIG,
      title: xssTitle,
    });
    expect(resolved.source).toBe("runtime-validated");
    expect(resolved.title).toBe(xssTitle);
  });

  it("fails closed on malformed non-object or non-string runtime config inputs", () => {
    const bogus = { title: 42, body: null, ctaLabel: {}, ctaUrl: [] } as unknown as SustainabilityRailSponsorConfig;
    expect(SustainabilityRailPolicy.resolveSponsorCard(bogus)).toEqual(SponsorCardVO.defaultOffline().toDTO());
    expect(SustainabilityRailPolicy.resolveSponsorCard("oops" as unknown as SustainabilityRailSponsorConfig)).toEqual(
      SponsorCardVO.defaultOffline().toDTO(),
    );
  });
});
