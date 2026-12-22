/** What a screen shows before there is anything to list: a title, one line, and the next step. */
export function EmptyState({
  title,
  children,
  action,
}: {
  title: string
  children: React.ReactNode
  action?: React.ReactNode
}) {
  return (
    <div className="empty">
      <div className="bub" aria-hidden="true">
        <span className="a">Aa</span>
        <span className="z" lang="ja">
          あ
        </span>
      </div>
      <p className="empty-title">{title}</p>
      <p className="muted">{children}</p>
      {action}
    </div>
  )
}
