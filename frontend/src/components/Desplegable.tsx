import { useState, type CSSProperties } from "react";
import { cn } from "cn";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import "./desplegable.css";

export type OpcionDesplegable = {
  valor: string;
  etiqueta: string;
  deshabilitada?: boolean;
};

export function Desplegable({
  name,
  value,
  defaultValue,
  onChange,
  opciones,
  placeholder = "Elige…",
  required,
  disabled,
  id,
  className,
  listaClassName,
  style,
  size = "default",
  "aria-label": ariaLabel,
}: {
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (valor: string) => void;
  opciones: readonly OpcionDesplegable[];
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  id?: string;
  className?: string;
  listaClassName?: string;
  style?: CSSProperties;
  size?: "sm" | "default";
  "aria-label"?: string;
}) {
  const [interno, setInterno] = useState(defaultValue ?? "");
  const actual = value ?? interno;
  const etiqueta = opciones.find((opcion) => opcion.valor === actual)?.etiqueta;

  function cambiar(siguiente: string) {
    if (value === undefined) setInterno(siguiente);
    onChange?.(siguiente);
  }

  return (
    <span className="desplegable" style={style}>
      {name ? <input type="hidden" name={name} value={actual} required={Boolean(required && !actual)} /> : null}
      <Select value={actual || undefined} onValueChange={cambiar} disabled={disabled} required={required}>
        <SelectTrigger
          id={id}
          size={size}
          aria-label={ariaLabel}
          title={etiqueta}
          className={cn("desplegable-disparo", className)}
        >
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent position="popper" align="start" className={cn("desplegable-lista", listaClassName)}>
          {opciones.map((opcion) => (
            <SelectItem
              key={opcion.valor}
              value={opcion.valor}
              disabled={opcion.deshabilitada}
              title={opcion.etiqueta}
            >
              {opcion.etiqueta}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </span>
  );
}
