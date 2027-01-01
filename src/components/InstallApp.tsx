import { useEffect, useState } from "react";
import { useI18n } from "../i18n/I18nProvider";
import Icon from "./Icon";
import Modal from "./Modal";

type InstallEvent = Event & { prompt: () => Promise<void> };
// The browser offers this once, soon after the page opens, so it is caught as soon as this file loads.
let offer: InstallEvent | null = null;
window.addEventListener("beforeinstallprompt", (event) => { event.preventDefault(); offer = event as InstallEvent; });

const installed = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
// iPads say they are Macs, but Macs have no touch screen.
const apple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** Puts the app on the phone's home screen. Not shown once it is there, or where the browser can't. */
export default function InstallApp() {
  const { t } = useI18n();
  const [steps, setSteps] = useState(false);
  const [gone, setGone] = useState(installed);
  useEffect(() => {
    const done = () => setGone(true);
    window.addEventListener("appinstalled", done);
    return () => window.removeEventListener("appinstalled", done);
  }, []);
  if (gone || (!offer && !apple())) return null;
  return (<>
    <button type="button" onClick={() => { if (offer) { void offer.prompt(); offer = null; } else setSteps(true); }}><Icon name="download" size={20} /><span>{t("app.install")}</span></button>
    {steps && <Modal title={t("app.install")} onClose={() => setSteps(false)}><div className="modal-body"><ol className="steps install-steps"><li>{t("app.installShare")}</li><li>{t("app.installAdd")}</li></ol></div></Modal>}
  </>);
}
