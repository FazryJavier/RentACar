import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { FormSheet } from "@/components/admin/crud/form-sheet";
import { Button, Field, Select } from "@/components/ui";

describe("FormSheet", () => {
  it("renders select lists inside the panel so they stack above its overlay", async () => {
    render(
      <FormSheet open onOpenChange={() => undefined} title="Tambah admin">
        <Field label="Cabang">
          <Select
            options={[
              { value: "1", label: "Jakarta" },
              { value: "2", label: "Bandung" },
            ]}
          />
        </Field>
      </FormSheet>,
    );
    const sheet = screen.getByRole("dialog", { name: "Tambah admin" });
    const user = userEvent.setup();

    within(sheet)
      .getByRole("combobox", { name: /Cabang/ })
      .focus();
    await user.keyboard("{ArrowDown}");

    expect(within(sheet).getByRole("listbox")).toBeInTheDocument();
    await user.click(within(sheet).getByRole("option", { name: "Bandung" }));
    expect(within(sheet).getByRole("combobox", { name: /Cabang/ })).toHaveTextContent("Bandung");
  });

  it("returns focus to the button that opened it", async () => {
    function Page() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <Button onClick={() => setOpen(true)}>Ubah</Button>
          <FormSheet open={open} onOpenChange={setOpen} title="Ubah pelanggan">
            isi
          </FormSheet>
        </>
      );
    }
    render(<Page />);
    const user = userEvent.setup();
    const opener = screen.getByRole("button", { name: "Ubah" });

    await user.click(opener);
    await user.click(await screen.findByRole("button", { name: "Tutup" }));

    await waitFor(() => expect(opener).toHaveFocus());
  });
});
