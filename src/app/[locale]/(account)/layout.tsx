// Pages about the person who is signed in: one narrow column, like the sign-in pages.
export default function AccountLayout({ children }: LayoutProps<"/[locale]">) {
  return <div className="mx-auto flex w-full max-w-md flex-col gap-6">{children}</div>;
}
