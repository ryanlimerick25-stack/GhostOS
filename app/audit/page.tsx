"use client";

import { useState, useEffect, useRef } from "react";
import { usePostHog } from "posthog-js/react";
import { useUser } from "@clerk/nextjs";

type AuditResult = {
  readiness_score: number;
  estimated_first_deal_range_usd: { low: number; target: number; high: number };
  best_fit_brands: { name: string; url: string }[];
  why_brands_would_pay: string[];
  top_gaps_to_fix_next_14_days: string[];
  next_actions: { today: string[]; this_week: string[]; this_month: string[] };
  media_kit_positioning?: string;
  media_kit_brand_pitch_bullets?: string[];
  rate_card_usd?: {
    single_post: number;
    three_post_package: number;
    monthly_ambassador: number;
    usage_rights_addon: number;
    exclusivity_addon: number;
  };
  cold_outreach_templates?: {
    direct_brand: string;
    agency: string;
    follow_up: string;
  };
};

const loadingMessages = [
  "Analyzing your profile",
  "Scanning your content",
  "Checking brand compatibility",
  "Calculating deal potential",
  "Generating your audit"
];

export default function AuditPage() {
  const posthog = usePostHog();
  const { user, isLoaded } = useUser();
  const [followers, setFollowers] = useState("");
  const [avgViews, setAvgViews] = useState("");
  const [engagementRate, setEngagementRate] = useState("");
  const [niche, setNiche] = useState("");
  const [audienceGeo, setAudienceGeo] = useState("");
  const [tiktokHandle, setTiktokHandle] = useState("");
  const [loading, setLoading] = useState(false);
  const [freeAuditsUsed, setFreeAuditsUsed] = useState(0);
  const [loadingMessageIndex, setLoadingMessageIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AuditResult | null>(null);
  const [preview, setPreview] = useState(false);
  const [fromCache, setFromCache] = useState(false);
  const [sharing, setSharing] = useState(false);
  const shareCardRef = useRef<HTMLDivElement>(null);

  async function handleShare() {
    if (!result) return;
    posthog.capture("share_card_clicked");
    setSharing(true);
    try {
      const html2canvas = (await import("html2canvas")).default;
      const card = shareCardRef.current;
      if (!card) return;
      const canvas = await html2canvas(card, {
        scale: 2,
        backgroundColor: "#04040a",
        useCORS: true,
        logging: false,
      });

      canvas.toBlob(async (blob) => {
        if (!blob) return;
        const file = new File([blob], "ghostos-score.png", { type: "image/png" });
        const shareText = `I just got my brand deal readiness score: ${result.readiness_score}/100 🎯\n\nMy estimated first deal range: $${result.estimated_first_deal_range_usd.low.toLocaleString()} – $${result.estimated_first_deal_range_usd.high.toLocaleString()}\n\nFind out yours → ghostos.live`;

        // Try native share sheet first (mobile)
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: "My GhostOS Brand Deal Score",
            text: shareText,
            files: [file],
          });
        } else if (navigator.share) {
          // Share without file (some browsers)
          await navigator.share({
            title: "My GhostOS Brand Deal Score",
            text: shareText,
            url: "https://ghostos.live",
          });
        } else {
          // Desktop fallback — download the image
          const link = document.createElement("a");
          link.download = "ghostos-score.png";
          link.href = canvas.toDataURL("image/png");
          link.click();
        }
        setSharing(false);
      }, "image/png");
    } catch (e) {
      console.error("Share failed:", e);
      setSharing(false);
    }
  }
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  async function fetchTikTokProfile() {
    if (!tiktokHandle.trim()) { setFetchError("Enter your TikTok handle first."); return; }
    setFetching(true); setFetchError(null);
    try {
      const res = await fetch("/api/tiktok?username=" + tiktokHandle.replace("@", ""));
      const data = await res.json();
      if (data.error) { setFetchError("Account not found or is private. Enter stats manually."); return; }
      setFollowers(String(data.followers));
      setAvgViews(String(data.avgViews));
      setEngagementRate(String(data.engagementRate));
    } catch {
      setFetchError("Failed to fetch TikTok data. Enter manually.");
    } finally { setFetching(false); }
  }

  useEffect(() => {
    const used = parseInt(localStorage.getItem("free_audits_used") || "0");
    setFreeAuditsUsed(used);
  }, []);

  // Anonymous visitors can run a preview audit (score + deal range).
  // The full report is gated behind sign-up; the API enforces a per-IP cap.

  useEffect(() => {
    if (!loading) {
      setLoadingMessageIndex(0);
      return;
    }
    setLoadingMessageIndex(0);
    const interval = setInterval(() => {
      setLoadingMessageIndex((prev) => (prev + 1) % loadingMessages.length);
    }, 2000);
    return () => clearInterval(interval);
  }, [loading]);



  async function runAudit() {
    const isProUser = user?.publicMetadata?.is_pro === true;
    const isLoggedIn = !!user;

    if (isProUser) {
      // proceed
    } else if (isLoggedIn) {
      const res = await fetch("/api/audits");
      const json = await res.json();
      const serverCount = json?.count ?? 0;
      if (serverCount >= 1) {
        setError("You've used your 1 free audit. Upgrade to GhostOS Pro for unlimited audits.");
        return;
      }
    }
    // Anonymous: no client-side gate. The server returns a preview and caps by IP.

    setLoading(true);
    try {
      posthog.capture("audit_submitted", { niche, audienceGeo, followers: Number(followers), avgViews: Number(avgViews), engagementRate: Number(engagementRate) }, { send_instantly: true });
    } catch {
      // Analytics must not prevent the audit request.
    }
    setError(null);
    setResult(null);
    setPreview(false);
    setFromCache(false);

    try {
      const res = await fetch("/api/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          followers: Number(followers),
          avgViews: Number(avgViews),
          engagementRate: Number(engagementRate),
          niche,
          audienceGeo,
          tiktokHandle: tiktokHandle.replace("@", ""),
        }),
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Request failed");
      setResult(json.data);
      setPreview(!!json.preview);
      setFromCache(json.cached === true);
      if (json.data) {
        try {
          posthog.capture("audit_result_received", { preview: !!json.preview, cached: json.cached === true, authenticated: isLoggedIn }, { send_instantly: true });
        } catch {
          // Analytics must not block the result.
        }
      }

      if (!isLoggedIn) {
        const used = parseInt(localStorage.getItem("free_audits_used") || "0");
        const newCount = used + 1;
        localStorage.setItem("free_audits_used", String(newCount));
        setFreeAuditsUsed(newCount);
      }
    } catch (e: any) {
      setError(e.message || "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  const score = result?.readiness_score ?? 0;
  const scoreColor = score >= 75 ? "#4ade80" : score >= 50 ? "#facc15" : "#f87171";

  return (
    <>
      <style>{`
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        body { background: #080808; color: #e8e6e1; font-family: 'Geist', sans-serif; min-height: 100vh; }
        .page { min-height: 100vh; background: #080808; background-image: radial-gradient(ellipse 80% 50% at 50% -10%, rgba(120, 90, 255, 0.08), transparent), radial-gradient(ellipse 60% 40% at 80% 100%, rgba(255, 180, 50, 0.04), transparent); }
        .container { max-width: 780px; margin: 0 auto; padding: 60px 24px 100px; }
        .header { margin-bottom: 56px; }
        .eyebrow { font-family: 'DM Mono', monospace; font-size: 10px; letter-spacing: 0.2em; text-transform: uppercase; color: #6b6b6b; margin-bottom: 12px; }
        .title { font-family: 'DM Serif Display', serif; font-size: clamp(32px, 5vw, 48px); font-weight: 400; line-height: 1.1; color: #f0ede8; letter-spacing: -0.02em; }
        .title em { font-style: italic; color: #c9b8ff; }
        .subtitle { margin-top: 12px; font-size: 14px; color: #999; font-weight: 300; letter-spacing: 0.01em; }
        .form-card { background: #0f0f0f; border: 1px solid #1e1e1e; border-radius: 20px; padding: 32px; position: relative; overflow: hidden; }
        .form-card::before { content: ''; position: absolute; top: 0; left: 0; right: 0; height: 1px; background: linear-gradient(90deg, transparent, rgba(201, 184, 255, 0.3), transparent); }
        .form-grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; } @media(max-width:700px) { .form-grid-3 { grid-template-columns: 1fr; } }
        .form-grid-2 { display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px; margin-top: 16px; } @media(max-width:700px) { .form-grid-2 { grid-template-columns: 1fr; } }
        @media (max-width: 600px) { .form-grid-3, .form-grid-2 { grid-template-columns: 1fr; } }
        .field label { display: block; }
        .field-label { font-family: 'DM Mono', monospace; font-size: 10px; letter-spacing: 0.15em; text-transform: uppercase; color: #666; margin-bottom: 8px; display: block; }
        .field input { width: 100%; background: #080808; border: 1px solid #1e1e1e; border-radius: 10px; padding: 10px 14px; font-size: 14px; color: #e8e6e1; font-family: 'Geist', sans-serif; outline: none; transition: border-color 0.2s; }
        .field input:focus { border-color: #3d3d3d; }
        .run-btn { margin-top: 24px; width: 100%; padding: 14px; background: #c9b8ff; color: #0a0814; border: none; border-radius: 12px; font-family: 'Geist', sans-serif; font-size: 14px; font-weight: 600; letter-spacing: 0.03em; cursor: pointer; transition: all 0.2s; }
        .run-btn:hover:not(:disabled) { background: #ddd0ff; transform: translateY(-1px); box-shadow: 0 8px 30px rgba(201, 184, 255, 0.2); }
        .run-btn:disabled { opacity: 0.5; cursor: not-allowed; }
        .loading-dots::after { content: ''; animation: dots 1.2s steps(4, end) infinite; }
        .share-card { background: #04040a; border: 1px solid rgba(167,139,250,0.2); border-radius: 20px; padding: 32px; margin-bottom: 24px; position: relative; overflow: hidden; }
        .share-card::before { content: ''; position: absolute; top: 0; left: 0; right: 0; height: 2px; background: linear-gradient(90deg, #a78bfa, #818cf8); }
        .share-card-logo { display: flex; align-items: center; gap: 8px; margin-bottom: 24px; }
        .share-card-dot { width: 8px; height: 8px; border-radius: 50%; background: #a78bfa; box-shadow: 0 0 8px #a78bfa; }
        .share-card-brand { font-family: 'Playfair Display', serif; font-size: 16px; font-weight: 700; color: rgba(255,255,255,0.9); }
        .share-card-score-row { display: flex; align-items: center; justify-content: space-between; margin-bottom: 20px; }
        .share-card-score-num { font-family: 'Playfair Display', serif; font-size: 72px; font-weight: 700; line-height: 1; }
        .share-card-score-label { font-size: 13px; color: rgba(255,255,255,0.4); letter-spacing: 0.1em; text-transform: uppercase; margin-top: 4px; }
        .share-card-right { text-align: right; }
        .share-card-range-label { font-size: 11px; color: rgba(255,255,255,0.3); letter-spacing: 0.1em; text-transform: uppercase; margin-bottom: 4px; }
        .share-card-range-val { font-size: 20px; font-weight: 600; color: rgba(255,255,255,0.9); }
        .share-card-tagline { font-size: 12px; color: rgba(255,255,255,0.25); margin-top: 16px; }
        .share-btn { display: inline-flex; align-items: center; gap: 8px; padding: 10px 22px; border-radius: 10px; background: rgba(167,139,250,0.1); border: 1px solid rgba(167,139,250,0.25); color: #a78bfa; font-size: 13px; font-weight: 500; cursor: pointer; font-family: inherit; transition: all 0.2s; margin-top: 16px; }
        .share-btn:hover { background: rgba(167,139,250,0.18); border-color: rgba(167,139,250,0.4); }
        .audit-overlay { position: fixed; inset: 0; background: rgba(4,4,10,0.92); backdrop-filter: blur(12px); z-index: 1000; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 32px; }
        .audit-overlay-spinner { width: 64px; height: 64px; border: 3px solid rgba(167,139,250,0.15); border-top: 3px solid #a78bfa; border-radius: 50%; animation: spin 0.9s linear infinite; }
        .audit-overlay-title { font-family: 'Playfair Display', serif; font-size: clamp(22px,3vw,32px); font-weight: 600; color: rgba(255,255,255,0.9); letter-spacing: -0.01em; text-align: center; }
        .audit-overlay-sub { font-size: 14px; color: rgba(255,255,255,0.35); font-family: 'DM Mono', monospace; letter-spacing: 0.05em; text-align: center; }
        .audit-overlay-dots { display: flex; gap: 8px; }
        .audit-overlay-dot { width: 8px; height: 8px; border-radius: 50%; background: #a78bfa; animation: dotPulse 1.4s ease infinite; }
        .audit-overlay-dot:nth-child(2) { animation-delay: 0.2s; }
        .audit-overlay-dot:nth-child(3) { animation-delay: 0.4s; }
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes dotPulse { 0%,100%{opacity:0.2;transform:scale(0.8)} 50%{opacity:1;transform:scale(1)} }
        @keyframes dots { 0%, 20% { content: ''; } 40% { content: '.'; } 60% { content: '..'; } 80%, 100% { content: '...'; } }
        .error-box { margin-top: 16px; padding: 12px 16px; background: rgba(239, 68, 68, 0.06); border: 1px solid rgba(239, 68, 68, 0.2); border-radius: 10px; font-size: 13px; color: #fca5a5; }
        .cache-badge { display: inline-flex; align-items: center; gap: 6px; background: rgba(74, 222, 128, 0.06); border: 1px solid rgba(74, 222, 128, 0.2); border-radius: 99px; padding: 5px 12px; font-family: 'DM Mono', monospace; font-size: 10px; letter-spacing: 0.1em; text-transform: uppercase; color: #4ade80; margin-bottom: 20px; }
        .cache-badge-dot { width: 5px; height: 5px; border-radius: 50%; background: #4ade80; }
        .results { margin-top: 40px; animation: fadeUp 0.4s ease; }
        @keyframes fadeUp { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }
        .score-hero { background: #0f0f0f; border: 1px solid #1e1e1e; border-radius: 20px; padding: 36px 32px; display: flex; align-items: center; justify-content: space-between; gap: 24px; position: relative; overflow: hidden; }
        .score-hero::before { content: ''; position: absolute; top: 0; left: 0; right: 0; height: 1px; background: linear-gradient(90deg, transparent, rgba(201, 184, 255, 0.2), transparent); }
        .score-label { font-family: 'DM Mono', monospace; font-size: 10px; letter-spacing: 0.2em; text-transform: uppercase; color: #4a4a4a; margin-bottom: 8px; }
        .score-title { font-family: 'DM Serif Display', serif; font-size: 22px; font-weight: 400; color: #f0ede8; }
        .score-desc { margin-top: 6px; font-size: 13px; color: #444; }
        .score-number { font-family: 'DM Serif Display', serif; font-size: 72px; font-weight: 400; line-height: 1; letter-spacing: -0.03em; flex-shrink: 0; }
        .score-denom { font-size: 28px; color: #333; }
        .score-bar-wrap { margin-top: 24px; height: 3px; background: #1a1a1a; border-radius: 99px; overflow: hidden; }
        .score-bar-fill { height: 100%; border-radius: 99px; transition: width 1s ease; }
        .deal-range { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-top: 16px; }
        @media (max-width: 500px) { .deal-range { grid-template-columns: 1fr; } }
        .deal-card { background: #080808; border: 1px solid #1a1a1a; border-radius: 14px; padding: 16px 18px; }
        .deal-card-label { font-family: 'DM Mono', monospace; font-size: 9px; letter-spacing: 0.2em; text-transform: uppercase; color: #3a3a3a; margin-bottom: 6px; }
        .deal-card-value { font-family: 'DM Serif Display', serif; font-size: 28px; color: #e8e6e1; letter-spacing: -0.02em; }
        .deal-card.target { border-color: rgba(201, 184, 255, 0.2); background: rgba(201, 184, 255, 0.03); }
        .deal-card.target .deal-card-label { color: #7a6fa8; }
        .deal-card.target .deal-card-value { color: #c9b8ff; }
        .section-block { margin-top: 24px; background: #0f0f0f; border: 1px solid #1e1e1e; border-radius: 20px; padding: 28px 32px; }
        .section-eyebrow { font-family: 'DM Mono', monospace; font-size: 9px; letter-spacing: 0.2em; text-transform: uppercase; color: #4a4a4a; margin-bottom: 16px; }
        .tags { display: flex; flex-wrap: wrap; gap: 8px; }
        .tag { background: #141414; border: 1px solid #232323; border-radius: 99px; padding: 6px 14px; font-size: 12px; color: #888; }
        .bullet-list { list-style: none; display: flex; flex-direction: column; gap: 10px; }
        .bullet-list li { display: flex; align-items: flex-start; gap: 12px; font-size: 14px; color: #888; line-height: 1.5; }
        .bullet-list li::before { content: '—'; color: #2e2e2e; flex-shrink: 0; margin-top: 1px; font-family: 'DM Mono', monospace; }
        .gap-list { list-style: none; display: flex; flex-direction: column; gap: 10px; }
        .gap-list li { display: flex; align-items: flex-start; gap: 12px; font-size: 14px; color: #aaa; line-height: 1.5; }
        .gap-dot { width: 6px; height: 6px; border-radius: 50%; background: #f87171; flex-shrink: 0; margin-top: 6px; }
        .actions-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
        @media (max-width: 600px) { .actions-grid { grid-template-columns: 1fr; } }
        .action-card { background: #080808; border: 1px solid #1a1a1a; border-radius: 14px; padding: 18px; }
        .action-card-title { font-family: 'DM Mono', monospace; font-size: 9px; letter-spacing: 0.2em; text-transform: uppercase; color: #c9b8ff; margin-bottom: 14px; }
        .rate-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }
        @media (max-width: 500px) { .rate-grid { grid-template-columns: 1fr; } }
        .rate-item { background: #080808; border: 1px solid #1a1a1a; border-radius: 14px; padding: 18px 20px; }
        .rate-item-label { font-size: 11px; color: #444; margin-bottom: 6px; font-family: 'DM Mono', monospace; letter-spacing: 0.05em; }
        .rate-item-value { font-family: 'DM Serif Display', serif; font-size: 26px; color: #e8e6e1; letter-spacing: -0.02em; }
        .rate-item.addon .rate-item-value { color: #4ade80; font-size: 22px; }
        .positioning-box { background: #080808; border: 1px solid #1e1e1e; border-left: 2px solid #c9b8ff; border-radius: 0 12px 12px 0; padding: 20px 24px; font-size: 14px; color: #aaa; line-height: 1.7; font-style: italic; }
        .template-block { background: #080808; border: 1px solid #1a1a1a; border-radius: 14px; padding: 20px 24px; }
        .template-label { font-family: 'DM Mono', monospace; font-size: 9px; letter-spacing: 0.2em; text-transform: uppercase; color: #4a4a4a; margin-bottom: 14px; }
        .template-text { font-size: 13px; color: #777; line-height: 1.75; white-space: pre-wrap; font-family: 'Geist', sans-serif; }

        .footer-badge { margin-top: 60px; text-align: center; font-family: 'DM Mono', monospace; font-size: 10px; letter-spacing: 0.15em; text-transform: uppercase; color: #444; }
      `}</style>

      <nav style={{position:"fixed",top:0,left:0,right:0,zIndex:100,display:"flex",alignItems:"center",justifyContent:"space-between",padding:"0 clamp(16px,4vw,40px)",height:"64px",background:"rgba(8,8,8,0.85)",backdropFilter:"blur(20px)",borderBottom:"1px solid rgba(255,255,255,0.05)"}}>
        <a href="/" style={{fontFamily:"'DM Serif Display',serif",fontSize:"18px",fontWeight:700,color:"rgba(255,255,255,0.9)",display:"flex",alignItems:"center",gap:"8px",textDecoration:"none"}}>
          <div style={{width:"7px",height:"7px",borderRadius:"50%",background:"#a78bfa",boxShadow:"0 0 10px #a78bfa"}} />
          GhostOS
        </a>
        <div style={{display:"flex",gap:"8px"}}>
          <a href="/pricing" style={{padding:"8px 18px",borderRadius:"99px",fontSize:"13px",fontWeight:500,color:"rgba(255,255,255,0.4)",textDecoration:"none"}}>Pricing</a>
          <a href="/dashboard" style={{padding:"8px 18px",borderRadius:"99px",fontSize:"13px",fontWeight:500,background:"rgba(255,255,255,0.04)",border:"1px solid rgba(255,255,255,0.08)",color:"rgba(255,255,255,0.6)",textDecoration:"none"}}>← Dashboard</a>
        </div>
      </nav>

      <div className="page" style={{paddingTop:"80px"}}>
        <div className="container">
          <div className="header">
            <div className="eyebrow">GhostOS</div>
            <h1 className="title">Brand Deal<br /><em>Readiness Audit</em></h1>
            <p className="subtitle">For TikTok creators with 20k–200k followers trying to land their first deal.</p>
          </div>

          <div style={{background:"rgba(167,139,250,0.06)",border:"1px solid rgba(167,139,250,0.15)",borderRadius:"12px",padding:"14px 18px",marginBottom:"16px",display:"flex",alignItems:"flex-start",gap:"12px"}}>
            <span style={{fontSize:"16px",flexShrink:0}}>📊</span>
            <div>
              <div style={{fontSize:"12px",fontWeight:500,color:"rgba(167,139,250,0.9)",letterSpacing:"0.08em",textTransform:"uppercase",marginBottom:"4px"}}>For accurate results</div>
              <div style={{fontSize:"13px",color:"rgba(255,255,255,0.45)",lineHeight:"1.6"}}>Open your <strong style={{color:"rgba(255,255,255,0.65)"}}>TikTok app → Profile → Analytics</strong> before filling this out. Use your real 28-day averages for views and engagement — not estimates.</div>
            </div>
          </div>

          <div className="form-card">
            <div className="form-grid-3">
              <NumberField label="Followers" value={followers} onChange={setFollowers} placeholder="e.g. 50,000" />
              <NumberField label="Avg Views" value={avgViews} onChange={setAvgViews} placeholder="e.g. 40,000" />
              <Field label="Engagement %" value={engagementRate} onChange={setEngagementRate} numeric />
            </div>
            <div className="form-grid-2">
              <NicheSelect label="Niche" value={niche} onChange={setNiche} />
              <GeoSelect label="Audience Geo" value={audienceGeo} onChange={setAudienceGeo} />
            </div>
            <div style={{marginTop:"16px"}}>
              <span className="field-label">TikTok Handle</span>
              <div style={{position:"relative"}}>
                <span style={{position:"absolute",left:"14px",top:"50%",transform:"translateY(-50%)",color:"#444",fontSize:"14px",fontFamily:"inherit",pointerEvents:"none"}}>@</span>
                <input value={tiktokHandle} onChange={e => setTiktokHandle(e.target.value.replace("@",""))} placeholder="yourcreatorname" style={{width:"100%",background:"#080808",border:"1px solid #1e1e1e",borderRadius:"10px",padding:"10px 14px 10px 28px",fontSize:"14px",color:"#e8e6e1",fontFamily:"inherit",outline:"none",boxSizing:"border-box"}} />
              </div>
              <div style={{display:"flex",alignItems:"center",gap:"8px",marginTop:"8px"}}>
                <button onClick={fetchTikTokProfile} disabled={fetching} style={{padding:"8px 16px",background:"rgba(167,139,250,0.1)",border:"1px solid rgba(167,139,250,0.3)",borderRadius:"8px",color:"#a78bfa",fontSize:"12px",fontWeight:500,cursor:"pointer",fontFamily:"inherit",transition:"all 0.2s"}}>
                  {fetching ? "Fetching..." : "✦ Auto-fill followers from TikTok"}
                </button>
                {fetchError && <span style={{fontSize:"11px",color:"#fca5a5"}}>{fetchError}</span>}
              </div>
              <div style={{fontSize:"11px",color:"#3a3a3a",marginTop:"6px",fontFamily:"'DM Mono',monospace",letterSpacing:"0.05em"}}>Optional — used to personalize your outreach templates</div>
            </div>
            <button className="run-btn" onClick={runAudit} disabled={loading}>
              {loading ? <span className="loading-dots">{loadingMessages[loadingMessageIndex]}</span> : "Run Audit →"}
            </button>
            {loading && (
              <div className="audit-overlay">
                <div className="audit-overlay-spinner" />
                <div>
                  <div className="audit-overlay-title">Running your audit...</div>
                  <div className="audit-overlay-sub" style={{marginTop:"8px"}}>{loadingMessages[loadingMessageIndex]}</div>
                </div>
                <div className="audit-overlay-dots">
                  <div className="audit-overlay-dot" />
                  <div className="audit-overlay-dot" />
                  <div className="audit-overlay-dot" />
                </div>
              </div>
            )}
            {error && <div className="error-box">{error}</div>}
          </div>

          {result && (
            <div className="results">
              {fromCache && (
                <div className="cache-badge">
                  <div className="cache-badge-dot" />
                  Instant result · Retrieved from cache
                </div>
              )}
              <div className="score-hero">
                <div style={{ flex: 1 }}>
                  <div className="score-label">Readiness Score</div>
                  <div className="score-title">Brand Deal Readiness</div>
                  <div className="score-desc">How close you are to landing your first deal</div>
                  <div className="score-bar-wrap" style={{ marginTop: 20 }}>
                    <div className="score-bar-fill" style={{ width: `${score}%`, background: scoreColor }} />
                  </div>
                </div>
                <div className="score-number" style={{ color: scoreColor }}>
                  {score}<span className="score-denom">/100</span>
                </div>
              </div>

              {/* Share Score Card */}
              <div ref={shareCardRef} className="share-card">
                <div className="share-card-logo">
                  <div className="share-card-dot" />
                  <div className="share-card-brand">GhostOS</div>
                </div>
                <div className="share-card-score-row">
                  <div>
                    <div className="share-card-score-num" style={{color: scoreColor}}>{score}</div>
                    <div className="share-card-score-label">Brand Deal Readiness</div>
                  </div>
                  <div className="share-card-right">
                    <div className="share-card-range-label">Est. First Deal</div>
                    <div className="share-card-range-val">${result.estimated_first_deal_range_usd.low.toLocaleString()} – ${result.estimated_first_deal_range_usd.high.toLocaleString()}</div>
                  </div>
                </div>
                <div className="share-card-tagline">ghostos.live · AI-Powered Brand Deal Intelligence</div>
              </div>
              <div style={{display:"flex",gap:"10px",flexWrap:"wrap",marginTop:"16px"}}>
                <button className="share-btn" onClick={handleShare} disabled={sharing}>
                  {sharing ? "Generating..." : "📤 Share Score Card"}
                </button>
              </div>

              <div className="section-block">
                <div className="section-eyebrow">Estimated First Deal</div>
                <div className="deal-range">
                  <div className="deal-card"><div className="deal-card-label">Conservative</div><div className="deal-card-value">${result.estimated_first_deal_range_usd.low}</div></div>
                  <div className="deal-card target"><div className="deal-card-label">Target</div><div className="deal-card-value">${result.estimated_first_deal_range_usd.target}</div></div>
                  <div className="deal-card"><div className="deal-card-label">Best case</div><div className="deal-card-value">${result.estimated_first_deal_range_usd.high}</div></div>
                </div>
              </div>
              {preview && (
                <div className="section-block">
                  <div className="section-eyebrow">Unlock Your Full Report</div>
                  <div className="positioning-box">
                    Your full report includes your complete rate card, 6–8 named brands that would actually work with you, why they&apos;d pay, the top gaps to fix in 14 days, a day/week/month action plan, media-kit positioning, and 3 cold-outreach templates.
                  </div>
                  <a
                    href="/sign-up?redirect_url=/audit"
                    style={{display:"inline-block",marginTop:14,padding:"14px 28px",borderRadius:12,background:"#8b5cf6",color:"#fff",textDecoration:"none",fontWeight:600,fontSize:15}}
                  >
                    Create a free account to unlock →
                  </a>
                </div>
              )}

              {!preview && (<>
              <div className="section-block">
                <div className="section-eyebrow">Brands That Would Work With You</div>
                <div className="tags">{result.best_fit_brands.map((b, i) => <a className="tag" key={i} href={typeof b === "string" ? `https://www.google.com/search?q=${encodeURIComponent(b)}` : b.url} target="_blank" rel="noopener noreferrer" style={{textDecoration:"none",cursor:"pointer"}}>{typeof b === "string" ? b : b.name} ↗</a>)}</div>
              </div>
              <div className="section-block">
                <div className="section-eyebrow">Why Brands Would Pay You</div>
                <ul className="bullet-list">{result.why_brands_would_pay.map((x, i) => <li key={i}>{x}</li>)}</ul>
              </div>
              <div className="section-block">
                <div className="section-eyebrow">Top Gaps — Next 14 Days</div>
                <ul className="gap-list">{result.top_gaps_to_fix_next_14_days.map((x, i) => <li key={i}><span className="gap-dot" />{x}</li>)}</ul>
              </div>
              <div className="section-block">
                <div className="section-eyebrow">Action Plan</div>
                <div className="actions-grid">
                  {[{title:"Today",items:result.next_actions.today},{title:"This Week",items:result.next_actions.this_week},{title:"This Month",items:result.next_actions.this_month}].map(({title,items})=>(
                    <div className="action-card" key={title}><div className="action-card-title">{title}</div><ul className="bullet-list">{items.map((x,i)=><li key={i}>{x}</li>)}</ul></div>
                  ))}
                </div>
              </div>
              {result.media_kit_positioning && <div className="section-block"><div className="section-eyebrow">Media Kit Positioning</div><div className="positioning-box">{result.media_kit_positioning}</div></div>}
              {(result.media_kit_brand_pitch_bullets?.length ?? 0) > 0 && <div className="section-block"><div className="section-eyebrow">Media Kit Pitch Bullets</div><ul className="bullet-list">{result.media_kit_brand_pitch_bullets?.map((b,i)=><li key={i}>{b}</li>)}</ul></div>}
              {result.rate_card_usd && (
                <div className="section-block">
                  <div className="section-eyebrow">Rate Card (USD)</div>
                  <div className="rate-grid">
                    <div className="rate-item"><div className="rate-item-label">Single Post</div><div className="rate-item-value">${result.rate_card_usd.single_post}</div></div>
                    <div className="rate-item"><div className="rate-item-label">3-Post Package</div><div className="rate-item-value">${result.rate_card_usd.three_post_package}</div></div>
                    <div className="rate-item"><div className="rate-item-label">Monthly Ambassador</div><div className="rate-item-value">${result.rate_card_usd.monthly_ambassador}</div></div>
                    <div className="rate-item addon"><div className="rate-item-label">Usage Rights Add-on</div><div className="rate-item-value">+${result.rate_card_usd.usage_rights_addon}</div></div>
                    <div className="rate-item addon"><div className="rate-item-label">Exclusivity Add-on</div><div className="rate-item-value">+${result.rate_card_usd.exclusivity_addon}</div></div>
                  </div>
                </div>
              )}
              {result.cold_outreach_templates && (
                <div className="section-block">
                  <div className="section-eyebrow">Cold Outreach Templates</div>
                  <div style={{display:"flex",flexDirection:"column",gap:12}}>
                    {[{label:"Direct Brand",text:result.cold_outreach_templates.direct_brand},{label:"Agency",text:result.cold_outreach_templates.agency},{label:"Follow-Up",text:result.cold_outreach_templates.follow_up}].map(({label,text})=>(
                      <div className="template-block" key={label}><div className="template-label">{label}</div><div className="template-text">{text}</div></div>
                    ))}
                  </div>
                </div>
              )}
              </>)}
            </div>
          )}
          <div className="footer-badge">GhostOS · Powered by AI</div>
        </div>
      </div>
    </>
  );
}

const NICHES = ["Beauty & Skincare","Fashion & Style","Streetwear","Fitness & Gym","Health & Wellness","Food & Cooking","Travel & Lifestyle","Gaming","Anime & Pop Culture","Music & Dance","Comedy & Entertainment","Tech & Gadgets","Finance & Money","Sports","Pets & Animals","Parenting & Family","Art & Design","Photography","Mindfulness & Spirituality","Education & Study","Cars & Automotive","Home & Interior","DIY & Crafts"];
const GEOS = ["Primarily US","US — Northeast (NY, NJ, CT, MA, PA)","US — Southeast (FL, GA, NC, SC, TN, VA)","US — Midwest (IL, OH, MI, IN, WI, MN)","US — Southwest (TX, AZ, NM, NV)","US — West Coast (CA, WA, OR)","Alabama","Alaska","Arizona","Arkansas","California","Colorado","Connecticut","Delaware","Florida","Georgia","Hawaii","Idaho","Illinois","Indiana","Iowa","Kansas","Kentucky","Louisiana","Maine","Maryland","Massachusetts","Michigan","Minnesota","Mississippi","Missouri","Montana","Nebraska","Nevada","New Hampshire","New Jersey","New Mexico","New York","North Carolina","North Dakota","Ohio","Oklahoma","Oregon","Pennsylvania","Rhode Island","South Carolina","South Dakota","Tennessee","Texas","Utah","Vermont","Virginia","Washington","West Virginia","Wisconsin","Wyoming","UK","US + UK","US + Canada","International / Mixed"];

function Field({label,value,onChange,numeric}:{label:string;value:string;onChange:(v:string)=>void;numeric?:boolean}) {
  return <div className="field"><label><span className="field-label">{label}</span><input value={value} onChange={(e)=>onChange(e.target.value)} inputMode={numeric?"numeric":"text"} /></label></div>;
}

function NumberField({label,value,onChange,placeholder}:{label:string;value:string;onChange:(v:string)=>void;placeholder?:string}) {
  const display = value ? Number(value.replace(/,/g,"")).toLocaleString() : "";
  return <div className="field"><label><span className="field-label">{label}</span><input value={display} inputMode="numeric" placeholder={placeholder} onChange={(e)=>{const raw=e.target.value.replace(/,/g,"");if(/^\d*$/.test(raw))onChange(raw);}} /></label></div>;
}

function GeoSelect({label,value,onChange}:{label:string;value:string;onChange:(v:string)=>void}) {
  return <div className="field"><label><span className="field-label">{label}</span><select value={value} onChange={(e)=>onChange(e.target.value)} style={{width:"100%",background:"#080808",border:"1px solid #1e1e1e",borderRadius:"10px",padding:"10px 14px",fontSize:"14px",color:value?"#e8e6e1":"#3a3a3a",fontFamily:"inherit",outline:"none",cursor:"pointer",appearance:"none"}}><option value="" disabled>Select your audience...</option>{GEOS.map((g)=><option key={g} value={g} style={{background:"#111",color:"#fff"}}>{g}</option>)}</select></label></div>;
}

function NicheSelect({label,value,onChange}:{label:string;value:string;onChange:(v:string)=>void}) {
  return <div className="field"><label><span className="field-label">{label}</span><select value={value} onChange={(e)=>onChange(e.target.value)} style={{width:"100%",background:"#080808",border:"1px solid #1e1e1e",borderRadius:"10px",padding:"10px 14px",fontSize:"14px",color:value?"#e8e6e1":"#3a3a3a",fontFamily:"inherit",outline:"none",cursor:"pointer",appearance:"none"}}><option value="" disabled>Select your niche...</option>{NICHES.map((n)=><option key={n} value={n} style={{background:"#111",color:"#fff"}}>{n}</option>)}</select></label></div>;
}
