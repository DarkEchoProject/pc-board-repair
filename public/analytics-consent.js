(() => {
  const measurementId = document.currentScript.dataset.measurementId;
  const disabledFlag = `ga-disable-${measurementId}`;
  const provider = window.googlefc ??= {};
  const callbacks = provider.callbackQueue ??= [];
  let started = false;
  window[disabledFlag] = true;

  function syncConsent() {
    const granted = provider.ConsentModePurposeStatusEnum?.GRANTED;
    const status = provider.getGoogleConsentModeValues?.()?.analyticsStoragePurposeConsentStatus;
    const allowed = granted !== undefined && status === granted;
    window[disabledFlag] = !allowed;
    if (!allowed || started) return;

    started = true;
    const dataLayer = window.dataLayer ??= [];
    function queue() { dataLayer.push(arguments); }
    window.gtag = function () {
      if (!window[disabledFlag]) queue(...arguments);
    };
    queue("consent", "default", {
      analytics_storage: "granted",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });
    queue("js", new Date());
    queue("config", measurementId, { allow_google_signals: false, allow_ad_personalization_signals: false });

    const script = document.createElement("script");
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
    document.head.append(script);
  }

  callbacks.push({ CONSENT_MODE_DATA_READY: syncConsent });
  callbacks.push({
    CONSENT_API_READY() {
      window.__tcfapi?.("addEventListener", 0, (data, success) => {
        if (!success || !data) {
          window[disabledFlag] = true;
          return;
        }
        if (data.eventStatus === "cmpuishown") window[disabledFlag] = true;
        if (data.eventStatus === "useractioncomplete" || data.eventStatus === "tcloaded") {
          callbacks.push({ CONSENT_MODE_DATA_READY: syncConsent });
        }
      });
    },
  });
})();
