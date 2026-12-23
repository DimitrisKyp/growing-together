// The account pages: one narrow column, easy to fill in on a phone.
export default function AuthLayout({ children }: LayoutProps<"/[locale]">) {
  return <div className="mx-auto flex w-full max-w-md flex-col gap-6">{children}</div>;
}
