from django import forms


class ExactCheckbox(forms.CheckboxInput):
    """A box that confirms only with the value a browser posts for a ticked one. Django reads any
    other text, "0" and "off" included, as ticked, which would let a forged value accept a loss."""

    CONFIRMED = "on"

    def value_from_datadict(self, data, files, name):
        return data.get(name) == self.CONFIRMED
