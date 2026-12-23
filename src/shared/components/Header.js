"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import PropTypes from "prop-types";
import ProviderIcon from "@/shared/components/ProviderIcon";
import HeaderMenu from "@/shared/components/HeaderMenu";
import HeaderLanguage from "@/shared/components/HeaderLanguage";
import ThemeToggle from "@/shared/components/ThemeToggle";
import { useHeaderSearchStore } from "@/store/headerSearchStore";
import { useHeaderFilterStore } from "@/store/headerFilterStore";
import { MEDIA_PROVIDER_KINDS, AI_PROVIDERS, OAUTH_PROVIDERS, APIKEY_PROVIDERS } from "@/shared/constants/providers";
import { getProviderIconSrc } from "@/shared/utils/providerIcon";

const getPageInfo = (pathname) => {
  if (!pathname) return { title: "", description: "", breadcrumbs: [] };

  if (pathname === "/dashboard/media-providers/web") {
    return { title: "Web Fetch & Search", icon: "travel_explore", breadcrumbs: [] };
  }
  if (pathname.startsWith("/dashboard/media-providers/combo/")) {
    return { title: "Media Combo", icon: "layers", breadcrumbs: [] };
  }
  if (pathname === "/dashboard/basic-chat") {
    return { title: "Basic Chat", icon: "chat", breadcrumbs: [] };
  }
  if (pathname === "/dashboard/pxpipe") {
    return { title: "PXPIPE", icon: "image", breadcrumbs: [] };
  }

  // Media provider detail: /dashboard/media-providers/[kind]/[id]
  const mediaDetailMatch = pathname.match(/\/media-providers\/([^/]+)\/([^/]+)$/);
  if (mediaDetailMatch) {
    const kindId = mediaDetailMatch[1];
    const providerId = mediaDetailMatch[2];
    const kindConfig = MEDIA_PROVIDER_KINDS.find((k) => k.id === kindId);
    const provider = AI_PROVIDERS[providerId];
    return {
      title: provider?.name || providerId,
      description: "",
      breadcrumbs: [
        { label: "Media Providers", href: `/dashboard/media-providers/${kindId}` },
        { label: kindConfig?.label || kindId, href: `/dashboard/media-providers/${kindId}` },
        { label: provider?.name || providerId, image: getProviderIconSrc(providerId) },
      ],
    };
  }

  // Media provider kind: /dashboard/media-providers/[kind]
  const mediaKindMatch = pathname.match(/\/media-providers\/([^/]+)$/);
  if (mediaKindMatch) {
    const kindId = mediaKindMatch[1];
    const kindConfig = MEDIA_PROVIDER_KINDS.find((k) => k.id === kindId);
    return {
      title: kindConfig?.label || kindId,
      description: `Manage your ${kindConfig?.label || kindId} providers`,
      icon: kindConfig?.icon || "perm_media",
      breadcrumbs: [],
    };
  }

  // Provider detail page: /dashboard/providers/[id]
  const providerMatch = pathname.match(/\/providers\/([^/]+)$/);
  if (providerMatch) {
    const providerId = providerMatch[1];
    const providerInfo =
      OAUTH_PROVIDERS[providerId] || APIKEY_PROVIDERS[providerId];
    if (providerInfo) {
      return {
        title: providerInfo.name,
        description: "",
        breadcrumbs: [
          { label: "Providers", href: "/dashboard/providers" },
          {
            label: providerInfo.name,
            image: getProviderIconSrc(providerInfo.id),
          },
        ],
      };
    }
  }

  if (pathname.includes("/providers") && !pathname.includes("/media-providers"))
    return {
      title: "Providers",
      description: "Manage your AI provider connections",
      icon: "dns",
      breadcrumbs: [],
    };
  if (pathname === "/dashboard/system-prompts")
    return {
      title: "System Prompts",
      description: "Manage instructions for combos and models",
      icon: "description",
      breadcrumbs: [],
    };
  if (pathname.includes("/combos"))
    return {
      title: "Combos",
      description: "Model combos with fallback",
      icon: "layers",
      breadcrumbs: [],
    };
  if (pathname.includes("/usage"))
    return {
      title: "Usage & Analytics",
      description:
        "Monitor your API usage, token consumption, and request logs",
      icon: "bar_chart",
      breadcrumbs: [],
    };
  if (pathname.includes("/auth-files"))
    return {
      title: "Auth Files",
      description: "Map provider credentials stored in the local database",
      icon: "vpn_key",
      breadcrumbs: [],
    };
  if (pathname.includes("/quota"))
    return {
      title: "Quota Tracker",
      description: "Track and manage your API quota limits",
      icon: "data_usage",
      breadcrumbs: [],
    };
  if (pathname.includes("/mitm"))
    return {
      title: "MITM Proxy",
      description: "Intercept CLI tool traffic and route it through Duwn",
      icon: "security",
      breadcrumbs: [],
    };
  if (pathname.includes("/token-saver"))
    return {
      title: "Token Saver",
      description: "Compress prompts and outputs to save tokens",
      icon: "savings",
      breadcrumbs: [],
    };
  if (pathname.includes("/cli-tools"))
    return {
      title: "CLI Tools",
      description: "Configure CLI tools",
      icon: "terminal",
      breadcrumbs: [],
    };
  if (pathname.includes("/proxy-pools"))
    return {
      title: "Proxy Pools",
      description: "Manage your proxy pool configurations",
      icon: "lan",
      breadcrumbs: [],
    };
  if (pathname.includes("/skills"))
    return {
      title: "Agent Skills",
      description: "Copy a link and give your AI access through Duwn — no install needed",
      icon: "extension",
      breadcrumbs: [],
    };
  if (pathname.includes("/endpoint"))
    return {
      title: "Endpoint",
      description: "API endpoint configuration",
      icon: "api",
      breadcrumbs: [],
    };
  if (pathname.includes("/settings/pricing"))
    return {
      title: "Pricing",
      description: "Configure pricing rates for cost tracking",
      icon: "payments",
      breadcrumbs: [],
    };
  if (pathname.includes("/profile"))
    return {
      title: "Settings",
      description: "Manage your preferences",
      icon: "settings",
      breadcrumbs: [],
    };
  if (pathname.includes("/translator"))
    return {
      title: "Translator",
      description: "Debug translation flow between formats",
      icon: "translate",
      breadcrumbs: [],
    };
  if (pathname.includes("/console-log"))
    return {
      title: "Console Log",
      description: "Live server console output",
      icon: "monitor",
      breadcrumbs: [],
    };
  if (pathname === "/dashboard")
    return {
      title: "Endpoint",
      description: "API endpoint configuration",
      icon: "api",
      breadcrumbs: [],
    };
  return { title: "", description: "", breadcrumbs: [] };
};

export default function Header({ onMenuClick, showMenuButton = true }) {
  const pathname = usePathname();
  const [displayName, setDisplayName] = useState("");
  const [loginMethod, setLoginMethod] = useState("");

  // Memoize page info to prevent unnecessary recalculations
  const pageInfo = useMemo(() => getPageInfo(pathname), [pathname]);
  const { title, description, icon, breadcrumbs } = pageInfo;

  useEffect(() => {
    let cancelled = false;

    async function loadAuthStatus() {
      try {
        const res = await fetch("/api/auth/status", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) {
          setDisplayName(data?.displayName || data?.samlName || data?.samlEmail || data?.oidcName || data?.oidcEmail || "");
          setLoginMethod(data?.loginMethod || "");
        }
      } catch {
        if (!cancelled) {
          setDisplayName("");
          setLoginMethod("");
        }
      }
    }

    loadAuthStatus();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLogout = async () => {
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      if (res.ok) {
        window.location.assign("/login");
      }
    } catch (err) {
      console.error("Failed to logout:", err);
    }
  };

  return (
    <header className="z-20 grid min-h-16 shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2 px-2 py-2 sm:gap-x-3 sm:px-4 lg:grid-cols-[minmax(0,1fr)_auto_auto] lg:px-6">
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        {showMenuButton && (
          <button
            type="button"
            onClick={onMenuClick}
            className="flex size-9 shrink-0 items-center justify-center rounded-full text-text-main transition-colors hover:bg-surface-2 hover:text-primary lg:hidden"
            aria-label="Open navigation"
          >
            <span aria-hidden="true" className="material-symbols-outlined">menu</span>
          </button>
        )}

        {/* Page title with breadcrumbs */}
        <div className="flex flex-col min-w-0 flex-1">
          {breadcrumbs.length > 0 ? (
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              {breadcrumbs.map((crumb, index) => (
                <div
                  key={`${crumb.label}-${crumb.href || "current"}`}
                  className={`items-center gap-1.5 sm:gap-2 min-w-0 ${
                    index < breadcrumbs.length - 1 ? "hidden sm:flex shrink-0" : "flex flex-1"
                  }`}
                >
                  {index > 0 && (
                    <span className="material-symbols-outlined text-text-muted text-base hidden sm:inline">
                      chevron_right
                    </span>
                  )}
                  {crumb.href ? (
                    <Link
                      href={crumb.href}
                      className="text-text-muted hover:text-primary transition-colors truncate"
                    >
                      {crumb.label}
                    </Link>
                  ) : (
                    <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                      {crumb.image && (
                        <ProviderIcon
                          src={crumb.image}
                          alt={crumb.label}
                          size={28}
                          className="object-contain rounded max-w-[24px] max-h-[24px] sm:max-w-[28px] sm:max-h-[28px] shrink-0"
                          fallbackText={crumb.label.slice(0, 2).toUpperCase()}
                        />
                      )}
                      <h1 className="truncate text-base font-bold tracking-[-0.025em] text-text-main lg:text-[22px]">
                        {crumb.label}
                      </h1>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : title ? (
            <div>
              <div className="flex items-center gap-2">
                {icon && (
                  <span className="material-symbols-outlined text-primary text-xl lg:text-2xl">
                    {icon}
                  </span>
                )}
                <h1 className="truncate text-base font-bold tracking-[-0.025em] lg:text-[22px]">
                  {title}
                </h1>
              </div>
              {description && (
                <p className="hidden lg:block text-sm text-text-muted truncate">
                  {description}
                </p>
              )}
            </div>
          ) : null}
        </div>
      </div>

      <div className="order-last col-span-full grid grid-flow-col auto-cols-fr gap-2 empty:hidden lg:order-none lg:col-span-1 lg:auto-cols-auto">
        <HeaderFilter />
        <HeaderSearch />
      </div>

      {/* Right actions */}
      <div className="flex items-center gap-1.5 shrink-0">
        {displayName && (loginMethod === "OIDC" || loginMethod === "SAML") && (
          <div
            className="hidden xl:flex h-9 items-center max-w-[220px] px-3 rounded-full lg-inset text-xs text-text-muted truncate"
            title={displayName}
          >
            <span aria-hidden="true" className="material-symbols-outlined mr-1.5 text-primary" style={{ fontSize: "14px" }}>person</span>
            <span className="truncate">{displayName}</span>
            <span className="ml-2 shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
              {loginMethod}
            </span>
          </div>
        )}
        <div className="lg-inset flex min-h-9 items-center gap-0.5 rounded-full p-0.5">
          <ThemeToggle />
          <HeaderLanguage />
          <HeaderMenu onLogout={handleLogout} />
        </div>
      </div>
    </header>
  );
}

function HeaderFilter() {
  const visible = useHeaderFilterStore((s) => s.visible);
  const options = useHeaderFilterStore((s) => s.options);
  const value = useHeaderFilterStore((s) => s.value);
  const setValue = useHeaderFilterStore((s) => s.setValue);

  if (!visible) return null;

  return (
    <div className="relative min-w-0 lg:w-[140px]">
      <select
        value={value}
        onChange={(e) => setValue(e.target.value)}
        aria-label="Filter"
        className="w-full h-9 pl-3 rounded-full lg-inset appearance-none text-sm text-text-main cursor-pointer focus:outline-none focus:ring-2 focus:ring-brand-500/25 focus:border-brand-500/40 transition-all"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function HeaderSearch() {
  const visible = useHeaderSearchStore((s) => s.visible);
  const query = useHeaderSearchStore((s) => s.query);
  const placeholder = useHeaderSearchStore((s) => s.placeholder);
  const setQuery = useHeaderSearchStore((s) => s.setQuery);

  if (!visible) return null;

  return (
    <div className="relative min-w-0 lg:w-[200px] xl:w-[220px]">
      <span className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" style={{ fontSize: "18px" }}>
        search
      </span>
      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder || "Search"}
        className="lg-inset h-9 w-full rounded-full pl-8 pr-8 text-sm text-text-main transition-colors placeholder:text-text-muted/70 focus:outline-none focus:ring-2 focus:ring-brand-500/25"
      />
      {query && (
        <button
          type="button"
          onClick={() => setQuery("")}
          className="absolute right-1 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-main p-0.5 rounded"
          aria-label="Clear search"
        >
          <span className="material-symbols-outlined" style={{ fontSize: "16px" }}>close</span>
        </button>
      )}
    </div>
  );
}

Header.propTypes = {
  onMenuClick: PropTypes.func,
  showMenuButton: PropTypes.bool,
};
