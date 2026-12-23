create or replace function public.update_invoice(
  p_id uuid,
  p_customer_id uuid,
  p_customer_name text,
  p_customer_gstin text,
  p_customer_state text,
  p_customer_phone text,
  p_customer_address text,
  p_items jsonb,
  p_inter_state boolean,
  p_no_tax boolean,
  p_taxable numeric,
  p_cgst numeric,
  p_sgst numeric,
  p_igst numeric,
  p_round numeric,
  p_total numeric,
  p_pay_mode text,
  p_paid numeric,
  p_payments jsonb
) returns public.invoices
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := public.auth_shop_id();
  v_inv  public.invoices;
  it     jsonb;
  v_pid  text;
  v_qty  numeric;
  v_price numeric;
  v_disc numeric;
  v_gst  numeric;
  v_stock numeric;
  v_pname text;
  v_lines int;
  v_tol  numeric;
  v_taxable_calc numeric := 0;
  v_tax_calc     numeric := 0;
  old_it jsonb;
begin

  if v_shop is null then raise exception 'No shop for current user'; end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Invoice must have at least one item';
  end if;
  if p_pay_mode is null or p_pay_mode not in ('Cash', 'UPI', 'Card', 'Credit') then
    raise exception 'Invalid payment mode: %', coalesce(p_pay_mode, '(none)');
  end if;
  if p_taxable is null or p_cgst is null or p_sgst is null or p_igst is null
     or p_total is null or p_paid is null then
    raise exception 'Invoice totals are required';
  end if;
  if p_taxable < 0 or p_cgst < 0 or p_sgst < 0 or p_igst < 0 or p_total < 0 then
    raise exception 'Invoice amounts cannot be negative';
  end if;
  if p_paid < 0 or p_paid > p_total + 0.01 then
    raise exception 'Paid amount (%) must be between 0 and the invoice total (%)', p_paid, p_total;
  end if;
  if abs(coalesce(p_round, 0)) > 1 then
    raise exception 'Round-off must be within 1 rupee';
  end if;
  if p_payments is not null and jsonb_typeof(p_payments) <> 'array' then
    raise exception 'Payments must be a list';
  end if;
  for it in select * from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) loop
    if jsonb_typeof(it) <> 'object'
       or jsonb_typeof(it->'amount') is distinct from 'number'
       or (it->>'amount')::numeric < 0 then
      raise exception 'Invalid payment entry';
    end if;
    if coalesce(it->>'mode', 'Cash') not in ('Cash', 'UPI', 'Card', 'Credit', 'Cheque', 'Bank') then
      raise exception 'Invalid payment mode in payments: %', it->>'mode';
    end if;
  end loop;
  if p_customer_id is not null and not exists (
    select 1 from public.customers where id = p_customer_id and shop_id = v_shop
  ) then
    raise exception 'Customer not found in your shop';
  end if;

  -- Per-line validation + recompute taxable/tax from the lines themselves,
  -- so client-sent totals cannot quietly disagree with the items.
  v_lines := jsonb_array_length(p_items);
  for it in select * from jsonb_array_elements(p_items) loop
    if jsonb_typeof(it) <> 'object' then
      raise exception 'Invalid invoice item';
    end if;
    if coalesce(btrim(it->>'name'), '') = '' then
      raise exception 'Every invoice item needs a name';
    end if;
    if jsonb_typeof(it->'qty') is distinct from 'number'
       or jsonb_typeof(it->'price') is distinct from 'number' then
      raise exception 'Item "%" needs a numeric quantity and price', it->>'name';
    end if;
    if (it ? 'disc') and jsonb_typeof(it->'disc') not in ('number', 'null') then
      raise exception 'Discount for "%" must be a number', it->>'name';
    end if;
    if (it ? 'gst') and jsonb_typeof(it->'gst') not in ('number', 'null') then
      raise exception 'GST rate for "%" must be a number', it->>'name';
    end if;
    v_qty   := (it->>'qty')::numeric;
    v_price := (it->>'price')::numeric;
    v_disc  := case when jsonb_typeof(it->'disc') = 'number' then (it->>'disc')::numeric else 0 end;
    v_gst   := case when jsonb_typeof(it->'gst')  = 'number' then (it->>'gst')::numeric  else 0 end;
    if v_qty <= 0 then
      raise exception 'Quantity for "%" must be more than 0', it->>'name';
    end if;
    if v_price < 0 then
      raise exception 'Price for "%" cannot be negative', it->>'name';
    end if;
    if v_disc < 0 or v_disc > 100 then
      raise exception 'Discount for "%" must be between 0 and 100%%', it->>'name';
    end if;
    if not coalesce(p_no_tax, false) and v_gst not in (0, 5, 12, 18, 28) then
      raise exception 'GST rate for "%" must be 0, 5, 12, 18 or 28%%', it->>'name';
    end if;
    v_pid := nullif(btrim(coalesce(it->>'productId', '')), '');
    if v_pid is not null
       and v_pid !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
      raise exception 'Invalid product id for "%"', it->>'name';
    end if;
    v_taxable_calc := v_taxable_calc + v_qty * v_price * (1 - v_disc / 100);
    if not coalesce(p_no_tax, false) then
      v_tax_calc := v_tax_calc + v_qty * v_price * (1 - v_disc / 100) * v_gst / 100;
    end if;
  end loop;

  -- Tolerances: the app rounds each line to 2dp, so allow a couple of paise
  -- per line on taxable/tax, and 1 rupee on the (rupee-rounded) total.
  v_tol := 0.02 * v_lines + 0.05;
  if abs(p_taxable - v_taxable_calc) > v_tol then
    raise exception 'Taxable amount does not match the items (expected about %)',
      round(v_taxable_calc, 2);
  end if;
  if coalesce(p_no_tax, false) then
    if p_cgst > v_tol or p_sgst > v_tol or p_igst > v_tol then
      raise exception 'Tax amounts must be 0 on a no-tax bill';
    end if;
  elsif coalesce(p_inter_state, false) then
    if abs(p_igst - v_tax_calc) > v_tol or p_cgst > v_tol or p_sgst > v_tol then
      raise exception 'IGST does not match the items (expected about %)', round(v_tax_calc, 2);
    end if;
  else
    if abs(p_cgst - v_tax_calc / 2) > v_tol
       or abs(p_sgst - v_tax_calc / 2) > v_tol or p_igst > v_tol then
      raise exception 'CGST/SGST do not match the items (expected about % each)',
        round(v_tax_calc / 2, 2);
    end if;
  end if;
  if abs(p_total - (p_taxable + p_cgst + p_sgst + p_igst + coalesce(p_round, 0))) > 1 then
    raise exception 'Invoice total does not match taxable + tax + round-off';
  end if;
  if abs(p_total - (v_taxable_calc + v_tax_calc)) > 1 then
    raise exception 'Invoice total does not match the items (expected about %)',
      round(v_taxable_calc + v_tax_calc, 2);
  end if;

  select * into v_inv from public.invoices
   where id = p_id and shop_id = v_shop for update;
  if not found then raise exception 'Invoice not found'; end if;

  -- Use the locked row: a collection can commit while an edit is in flight.
  if exists (select 1 from public.credit_notes where invoice_id = p_id and shop_id = v_shop) then
    raise exception 'Invoices with recorded returns cannot be edited';
  end if;
  p_paid := coalesce(v_inv.paid, 0);
  p_payments := coalesce(v_inv.payments, '[]'::jsonb);
  if p_paid > p_total then raise exception 'Invoice total is below recorded payments'; end if;

  -- Put the old quantities back (skip service lines, deleted products and
  -- any legacy line whose qty is not a number).
  for old_it in select * from jsonb_array_elements(coalesce(v_inv.items, '[]'::jsonb)) loop
    v_pid := nullif(btrim(coalesce(old_it->>'productId', '')), '');
    if v_pid is not null
       and v_pid ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
       and jsonb_typeof(old_it->'qty') = 'number' then
      update public.products
         set stock = stock + (old_it->>'qty')::numeric
       where id = v_pid::uuid and shop_id = v_shop;
    end if;
  end loop;


  for it in select * from jsonb_array_elements(p_items) loop
    v_pid := nullif(btrim(coalesce(it->>'productId', '')), '');
    if v_pid is not null then
      v_qty := (it->>'qty')::numeric;
      select stock, name into v_stock, v_pname
        from public.products
       where id = v_pid::uuid and shop_id = v_shop
       for update;
      if not found then
        raise exception 'Product "%" was not found in your shop', coalesce(it->>'name', v_pid);
      end if;
      if v_stock < v_qty then
        raise exception 'Not enough stock for "%": % available, % billed', v_pname, v_stock, v_qty;
      end if;
      update public.products set stock = stock - v_qty
       where id = v_pid::uuid and shop_id = v_shop;
    end if;
  end loop;

  update public.invoices set
    customer_id = p_customer_id,
    customer_name = coalesce(nullif(btrim(p_customer_name), ''), 'Walk-in Customer'),
    customer_gstin = coalesce(p_customer_gstin, ''),
    customer_state = coalesce(p_customer_state, ''),
    customer_phone = coalesce(p_customer_phone, ''),
    customer_address = coalesce(p_customer_address, ''),
    items = p_items,
    inter_state = coalesce(p_inter_state, false),
    no_tax = coalesce(p_no_tax, false),
    taxable = p_taxable, cgst = p_cgst, sgst = p_sgst, igst = p_igst,
    round = coalesce(p_round, 0), total = p_total,
    pay_mode = p_pay_mode, paid = p_paid,
    payments = coalesce(p_payments, '[]'::jsonb)
   where id = p_id and shop_id = v_shop
   returning * into v_inv;

  return v_inv;
end $$;
revoke all on function public.update_invoice(uuid,uuid,text,text,text,text,text,jsonb,boolean,boolean,numeric,numeric,numeric,numeric,numeric,numeric,text,numeric,jsonb) from public, anon;
grant execute on function public.update_invoice(uuid,uuid,text,text,text,text,text,jsonb,boolean,boolean,numeric,numeric,numeric,numeric,numeric,numeric,text,numeric,jsonb) to authenticated;
