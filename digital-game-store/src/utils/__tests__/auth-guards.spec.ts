/**
 * auth-guards birim testleri: çekirdek müşteri auth/kayıt uçlarının yol eşleşmesi
 * (büyük/küçük harf, percent-encoding, sorgu dizisi, /auth/user ve /auth/oauth
 * istisnaları).
 */
import { isCoreCustomerAuthPath, isCoreCustomerCreateRequest } from "../auth-guards"

describe("isCoreCustomerAuthPath", () => {
  it("çekirdek müşteri auth uçlarını yakalar", () => {
    expect(isCoreCustomerAuthPath("/auth/customer/emailpass/register")).toBe(true)
    expect(isCoreCustomerAuthPath("/auth/customer/emailpass")).toBe(true)
    expect(isCoreCustomerAuthPath("/auth/customer/emailpass/callback")).toBe(true)
    expect(isCoreCustomerAuthPath("/auth/customer/emailpass/reset-password")).toBe(true)
    expect(isCoreCustomerAuthPath("/auth/customer/emailpass/update")).toBe(true)
    expect(isCoreCustomerAuthPath("/auth/customer/google/register")).toBe(true)
  })

  it("actor tipi ne olursa olsun yakalar (rota actor tipini doğrulamaz)", () => {
    expect(isCoreCustomerAuthPath("/auth/xyz/emailpass/register")).toBe(true)
    expect(isCoreCustomerAuthPath("/auth/customer2/emailpass")).toBe(true)
    expect(isCoreCustomerAuthPath("/auth/emailpass/user")).toBe(true)
  })

  it("harf duyarsız, percent-encoding çözülür, sorgu dizisi yok sayılır", () => {
    expect(isCoreCustomerAuthPath("/AUTH/Customer/EmailPass/Register")).toBe(true)
    expect(isCoreCustomerAuthPath("/auth/%63ustomer/emailpass/register")).toBe(true)
    expect(isCoreCustomerAuthPath("/auth/customer/emailpass/register?x=1")).toBe(true)
    expect(isCoreCustomerAuthPath(" /auth/customer/emailpass/register ")).toBe(true)
  })

  it("admin girişi (/auth/user/*) ve kendi sosyal akışımız (/auth/oauth/*) açık kalır", () => {
    expect(isCoreCustomerAuthPath("/auth/user/emailpass")).toBe(false)
    expect(isCoreCustomerAuthPath("/auth/user/emailpass/register")).toBe(false)
    expect(isCoreCustomerAuthPath("/auth/oauth/google")).toBe(false)
    expect(isCoreCustomerAuthPath("/auth/oauth/google/callback")).toBe(false)
  })

  it("çekirdek oturum araçlarını ve alakasız yolları kapsamaz", () => {
    expect(isCoreCustomerAuthPath("/auth/session")).toBe(false)
    expect(isCoreCustomerAuthPath("/auth/token/refresh")).toBe(false)
    expect(isCoreCustomerAuthPath("/auth/mfa/factors")).toBe(false)
    expect(isCoreCustomerAuthPath("/auth")).toBe(false)
    expect(isCoreCustomerAuthPath("/store/auth/login")).toBe(false)
    expect(isCoreCustomerAuthPath("/auth/customerx/emailpass/register")).toBe(true)
  })
})

describe("isCoreCustomerCreateRequest", () => {
  it("POST /store/customers uçlarını yakalar (/, sorgu dizisi, harf duyarsız)", () => {
    expect(isCoreCustomerCreateRequest("POST", "/store/customers")).toBe(true)
    expect(isCoreCustomerCreateRequest("POST", "/store/customers/")).toBe(true)
    expect(isCoreCustomerCreateRequest("POST", "/store/customers?fields=id")).toBe(true)
    expect(isCoreCustomerCreateRequest("post", "/Store/Customers")).toBe(true)
    expect(isCoreCustomerCreateRequest("POST", "/store/%63ustomers")).toBe(true)
  })

  it("müşterinin kendi uçlarını ve başka metotları kapsamaz", () => {
    expect(isCoreCustomerCreateRequest("GET", "/store/customers")).toBe(false)
    expect(isCoreCustomerCreateRequest("POST", "/store/customers/me")).toBe(false)
    expect(isCoreCustomerCreateRequest("POST", "/store/customers/me/orders")).toBe(false)
    expect(isCoreCustomerCreateRequest("POST", "/store/customersx")).toBe(false)
    expect(isCoreCustomerCreateRequest("POST", "/store/auth/register")).toBe(false)
  })
})
