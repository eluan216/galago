/**
 * Fixed night field behind the dashboard.
 * Motion is slow and sparse (bushbaby night vision), not SaaS blob soup.
 * Honors prefers-reduced-motion.
 */

export function DashboardAtmosphere() {
  return (
    <div className="dash-atmosphere" aria-hidden="true">
      <div className="dash-atmosphere__sky" />
      <div className="dash-atmosphere__stars dash-atmosphere__stars--a" />
      <div className="dash-atmosphere__stars dash-atmosphere__stars--b" />
      <div className="dash-atmosphere__bloom dash-atmosphere__bloom--lime" />
      <div className="dash-atmosphere__bloom dash-atmosphere__bloom--cyan" />
      <div className="dash-atmosphere__bloom dash-atmosphere__bloom--violet" />
      <div className="dash-atmosphere__iris" />
      <div className="dash-atmosphere__vignette" />
    </div>
  );
}
