# frozen_string_literal: true

# The client against a stand-in of the API: a tiny HTTP server on a local port.
require "minitest/autorun"
require "socket"
require "json"
require_relative "../lib/internetadventurer"

class TestClient < Minitest::Test
  def setup
    @server = TCPServer.new("127.0.0.1", 0)
    @port = @server.addr[1]
    @thread = Thread.new { loop { handle(@server.accept) } rescue nil }
  end

  def teardown
    @server.close
    @thread.kill
  end

  def handle(sock)
    line = sock.gets or return
    method, target = line.split
    headers = {}
    while (h = sock.gets) && h != "\r\n"
      k, v = h.split(":", 2)
      headers[k.downcase] = v.to_s.strip
    end
    sock.read(headers["content-length"].to_i) if headers["content-length"]
    status, body =
      if target.include?("/checkins")
        [200, target.include?("before=") ? { checkins: [{ id: "b" }], next_before: nil } : { checkins: [{ id: "a" }], next_before: 5 }]
      elsif target.end_with?("/lists") && method == "POST"
        headers["idempotency-key"] ? [201, { list: { id: "ia_l_1" } }] : [400, { detail: "no key" }]
      else
        [404, { title: "Not found", detail: "No such place.", request_id: "req_1" }]
      end
    text = JSON.generate(body)
    sock.write("HTTP/1.1 #{status} X\r\nContent-Type: application/json\r\nContent-Length: #{text.bytesize}\r\nConnection: close\r\n\r\n#{text}")
    sock.close
  end

  def test_pages_keys_and_errors
    ia = InternetAdventurer::Client.new("ia_key_test", base_url: "http://127.0.0.1:#{@port}/v1", max_retries: 0)
    ids = []
    ia.list_checkins_all { |k| ids << k["id"] }
    assert_equal %w[a b], ids
    assert_equal "ia_l_1", ia.create_list(name: "To try")["list"]["id"]
    err = assert_raises(InternetAdventurer::ApiError) { ia.get_place("nope") }
    assert_equal 404, err.status
    assert_equal "req_1", err.request_id
  end
end
