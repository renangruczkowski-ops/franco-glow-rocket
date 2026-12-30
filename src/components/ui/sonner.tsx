import { Toaster as Sonner } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      className="toaster group"
      // Padrão global: topo da tela, entra de cima para baixo e nunca cobre os botões de compra.
      position="top-center"
      duration={3000}
      visibleToasts={3}
      offset={{ top: "calc(env(safe-area-inset-top, 0px) + 72px)" }}
      mobileOffset={{
        top: "calc(env(safe-area-inset-top, 0px) + 68px)",
        left: "12px",
        right: "12px",
      }}
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg",
          description: "group-[.toast]:text-muted-foreground",
          actionButton: "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
