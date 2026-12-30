export function digitsOnly(value: string) {
  return value.replace(/\D/g, "");
}

export function formatCpf(value: string) {
  return digitsOnly(value)
    .slice(0, 11)
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
}

export function formatCnpj(value: string) {
  return digitsOnly(value)
    .slice(0, 14)
    .replace(/(\d{2})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1/$2")
    .replace(/(\d{4})(\d{1,2})$/, "$1-$2");
}

function validDocument(value: string, length: number, weights: number[][]) {
  const digits = digitsOnly(value);
  if (digits.length !== length || /^(\d)\1+$/.test(digits)) return false;
  return weights.every((row, index) => {
    const base = digits.slice(0, length - 2 + index);
    const sum = [...base].reduce(
      (total, digit, position) => total + Number(digit) * (row[position] ?? 0),
      0,
    );
    const remainder = sum % 11;
    const verifier = remainder < 2 ? 0 : 11 - remainder;
    return verifier === Number(digits[base.length]);
  });
}

export const isValidCpf = (value: string) =>
  validDocument(value, 11, [
    [10, 9, 8, 7, 6, 5, 4, 3, 2],
    [11, 10, 9, 8, 7, 6, 5, 4, 3, 2],
  ]);
export const isValidCnpj = (value: string) =>
  validDocument(value, 14, [
    [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
    [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
  ]);

export function maskCpf(value?: string | null) {
  const digits = digitsOnly(value ?? "");
  return digits.length === 11
    ? `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`
    : "Não informado";
}
