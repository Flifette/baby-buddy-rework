// These timeline layouts contain block-level markup. Give the whole card
// button semantics and native-equivalent keyboard operation.
export default function EntryAction({ onClick, children, className = "", ...props }) {
  const onKeyDown = (event) => {
    if (event.key === " ") event.preventDefault();
    if (event.key === "Enter" && !event.repeat) event.currentTarget.click();
  };
  const onKeyUp = (event) => {
    if (event.key === " ") {
      event.preventDefault();
      event.currentTarget.click();
    }
  };
  return <div {...props} className={`entry-clickable ${className}`.trim()}
    role="button" tabIndex={0} onClick={onClick} onKeyDown={onKeyDown} onKeyUp={onKeyUp}>{children}</div>;
}
