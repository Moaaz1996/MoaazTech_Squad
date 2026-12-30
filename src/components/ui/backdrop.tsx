/** The background of the pages before sign-in (CR-034, FR-188): the glow of the app and two rings that turn behind the card. */
export function Backdrop() {
  return (
    <div aria-hidden="true" className="glow">
      <span className="halo" />
      <span className="halo" />
    </div>
  );
}
