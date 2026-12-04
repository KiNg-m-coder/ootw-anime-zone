export default function Loading() {
  return (
    <main className="anizoni-splash min-h-screen" role="status" aria-label="Loading Anizoni">
      <div className="anizoni-splash__content">
        <img src="/anizoni-logo.webp" alt="Anizoni official logo" className="anizoni-splash__logo" />
        <p className="anizoni-splash__message">Entering the Anizoni World...</p>
        <span className="anizoni-splash__loader" aria-hidden="true"><i /><i /><i /></span>
      </div>
    </main>
  );
}
