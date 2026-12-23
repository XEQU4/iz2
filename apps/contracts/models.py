from django.db import models

from apps.companies.models import Supplier


class ContractQuerySet(models.QuerySet):
    def current(self):
        """One row per contract: the latest saved version of each family.

        The registry lists an amendment with the contract's full amount after
        that amendment, so summing every version would count a contract twice.
        """
        return self.filter(is_current_version=True)

    def heads(self):
        """One row per contract for display: the main contract, or the earliest
        saved version when the main contract itself is outside the saved period."""
        return self.filter(is_family_head=True)


class Contract(models.Model):
    class Kind(models.TextChoices):
        MAIN = 'main', 'Main contract'
        AMENDMENT = 'amendment', 'Amendment'

    supplier = models.ForeignKey(Supplier, on_delete=models.CASCADE, related_name="contracts")
    customer = models.ForeignKey(Supplier, null=True, blank=True, on_delete=models.PROTECT, related_name='purchases')
    # Tender numbers are not unique: a tender may have several
    # contracts/amendments, and the registry often leaves this field empty.
    tender_id = models.CharField(
        max_length=100,
        blank=True,
        db_index=True
    )
    # Numeric goszakup ID for /egzcontract/cpublic/show/<id> links
    contract_gos_id = models.BigIntegerField(null=True, blank=True, db_index=True)

    # Unique contract identifier used as the import key
    contract_number = models.CharField(
        max_length=255,
        unique=True,
        db_index=True
    )

    # Display title: the contract's subject once its card has been read, else
    # the procurement method the registry list shows in its place.
    title = models.CharField(max_length=1000)
    amount = models.DecimalField(max_digits=20, decimal_places=2)
    winner = models.BooleanField(default=False)
    customer_name = models.CharField(max_length=500, blank=True)
    customer_bin = models.CharField(max_length=12, blank=True)
    contract_date = models.DateField()
    created_at = models.DateTimeField(auto_now_add=True)

    # The registry list column that used to fill `title`.
    procurement_method = models.CharField(max_length=500, blank=True)
    # From the contract card ("Краткое содержание договора"); empty until read.
    subject = models.CharField(max_length=1000, blank=True)
    subject_kk = models.CharField(max_length=1000, blank=True)
    subject_type = models.CharField(max_length=100, blank=True)
    # Main contract or amendment. The family groups a main contract with its
    # amendments by the main contract's registry number.
    kind = models.CharField(max_length=12, choices=Kind.choices, blank=True)
    version = models.PositiveSmallIntegerField(default=0)
    family_number = models.CharField(max_length=255, blank=True, db_index=True)
    main_gos_id = models.BigIntegerField(null=True, blank=True)
    # Maintained by apps.contracts.families for every saved family.
    is_current_version = models.BooleanField(default=True, db_index=True)
    is_family_head = models.BooleanField(default=True, db_index=True)
    details_observation = models.ForeignKey('ingestion.SourceObservation', null=True, blank=True,
                                            on_delete=models.PROTECT, related_name='+')

    objects = ContractQuerySet.as_manager()

    class Meta:
        ordering = ["-contract_date"]

    def __str__(self):
        return self.title

    @property
    def goszakup_url(self):
        if self.contract_gos_id:
            return f"https://goszakup.gov.kz/ru/egzcontract/cpublic/show/{self.contract_gos_id}"
        return None


class ContractItem(models.Model):
    """One line of a contract version's subject list (the card's units tab)."""
    contract = models.ForeignKey(Contract, on_delete=models.CASCADE, related_name='items')
    position = models.PositiveIntegerField()
    ktru = models.CharField(max_length=40, blank=True)
    name = models.CharField(max_length=1000)
    quantity = models.DecimalField(max_digits=20, decimal_places=3, null=True, blank=True)
    unit = models.CharField(max_length=100, blank=True)
    unit_price = models.DecimalField(max_digits=20, decimal_places=2, null=True, blank=True)
    amount = models.DecimalField(max_digits=20, decimal_places=2, null=True, blank=True)
    observation = models.ForeignKey('ingestion.SourceObservation', on_delete=models.PROTECT, related_name='+')

    class Meta:
        ordering = ['contract_id', 'position']
        constraints = [models.UniqueConstraint(fields=['contract', 'position'], name='contracts_item_position_unique')]
