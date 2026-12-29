import 'should';

import * as request from 'supertest';
import nock from 'nock';
import { app as advancedWalletManagerApp } from '../../../advancedWalletManagerApp';
import { AppMode, AdvancedWalletManagerConfig, TlsMode, SigningMode } from '../../../shared/types';
import express from 'express';

import * as sinon from 'sinon';
import * as configModule from '../../../initConfig';
import coinFactory from '../../../shared/coinFactory';
import { BitGoAPI } from '@bitgo-beta/sdk-api';
import { BaseCoin } from '@bitgo-beta/sdk-core';
import { CoinFamily, coins } from '@bitgo-beta/statics';
import {
  SignParams,
  SignParamsSchema,
} from '../../../advancedWalletManager/keyProviderClient/types/sign';
import { isEthLikeCoin } from '../../../shared/coinUtils';

describe('signMultisigTransaction', () => {
  let cfg: AdvancedWalletManagerConfig;
  let app: express.Application;
  let agent: request.SuperAgentTest;

  // test cofig
  const keyProviderUrl = 'http://key-provider.invalid';
  const coin = 'hteth';
  const accessToken = 'test-token';

  // sinon stubs
  let configStub: sinon.SinonStub;

  before(() => {
    // nock config
    nock.disableNetConnect();
    nock.enableNetConnect('127.0.0.1');

    // app config
    cfg = {
      appMode: AppMode.ADVANCED_WALLET_MANAGER,
      signingMode: SigningMode.LOCAL,
      port: 0, // Let OS assign a free port
      bind: 'localhost',
      timeout: 60000,
      httpLoggerFile: '',
      keyProviderUrl: keyProviderUrl,
      tlsMode: TlsMode.DISABLED,
      clientCertAllowSelfSigned: true,
    };

    configStub = sinon.stub(configModule, 'initConfig').returns(cfg);

    // app setup
    app = advancedWalletManagerApp(cfg);
    agent = request.agent(app);
  });

  afterEach(() => {
    nock.cleanAll();
  });

  after(() => {
    configStub.restore();
  });

  // test cases
  it('should half-sign a multisig transaction successfully', async () => {
    const input = {
      source: 'user',
      pub: 'xpub661MyMwAqRbcGAEfZmG74QD11P4dCKRkuwpsJG87QKVPcMdA1PLe76de1Ted54rZ2gyqLYhmdhBCFMrt7AoVwPZwXa3Na9aUnvndvXbvmwu',
      txPrebuild: {
        feeInfo: {
          date: '2025-06-11T16:35:04.622Z',
          gasPrice: '11610471836',
          baseFee: '11478770445',
          gasUsedRatio: '0.9999833170418686',
          safeLowMinerTip: '521229555',
          normalMinerTip: '521229555',
          standardMinerTip: '521229555',
          fastestMinerTip: '521229555',
          ludicrousMinerTip: '550407891',
        },
        eip1559: { maxPriorityFeePerGas: '599413988', maxFeePerGas: '23556954878' },
        recipients: [
          {
            amount: '10000',
            address: '0xe9cbfdf9e02f4ee37ec81683a4be934b4eecc295',
          },
        ],
        nextContractSequenceId: 5,
        gasLimit: 200000,
        isBatch: false,
        coin: 'hteth',
        walletId: '68489ecff6fb16304670b327db8eb31a',
        walletContractAddress: '0xe9cbfdf9e02f4ee37ec81683a4be934b4eecc295',
        reqId: {}, // modified
        wallet: {
          // modified
          bitgo: {},
          baseCoin: {},
          _wallet: {},
        },
        buildParams: {},
      },
    };

    const mockKeyProviderResponse = {
      prv: 'xprv9s21ZrQH143K3gACTjj6hGGGTME8nrhuYiuGVsiVqyxQjZJ1Tr2PZJKAABHLm2gMSwqRmXBXT8VcXppDy43xjwvt9xdgkDSyRPsBUekEaPq',
      pub: 'xpub661MyMwAqRbcGAEfZmG74QD11P4dCKRkuwpsJG87QKVPcMdA1PLe76de1Ted54rZ2gyqLYhmdhBCFMrt7AoVwPZwXa3Na9aUnvndvXbvmwu',
      source: 'user',
      type: 'independent',
    };

    const keyProviderNock = nock(keyProviderUrl)
      .get(`/key/${input.pub}`)
      .query({ source: 'user' })
      .reply(200, mockKeyProviderResponse);

    const response = await agent
      .post(`/api/${coin}/multisig/sign`)
      .set('Authorization', `Bearer ${accessToken}`)
      .query({ source: input.source })
      .send(input);

    response.status.should.equal(200);
    response.body.should.have.property('halfSigned');

    keyProviderNock.done();
  });

  it('should sign a tbtc PSBT when walletPubs are provided', async () => {
    const txHexPrefix = '70736274ff'; // PSBT magic bytes
    const userPub =
      'xpub661MyMwAqRbcF3g1sUm7T5pN8ViCr9bS6XiQbq7dVXFdPEGYfhGgjjV2AFxTYVWik29y7NHmCZjWYDkt4RGw57HNYpHnoHeeqJV6s8hwcsV';
    const backupPub =
      'xpub661MyMwAqRbcEywGPF6Pg1FDUtHGyxsn7nph8dcy8GFLKvQ8hSCKgUm8sNbJhegDbmLtMpMnGZtrqfRXCjeDtfJ2UGDSzNTkRuvAQ5KNPcH';
    const bitgoPub =
      'xpub661MyMwAqRbcGcBurxn9ptqqKGmMhnKa8D7TeZkaWpfQNTeG4qKEJ67eb6Hy58kZBwPHqjUt5iApUwvFVk9ffQYaV42RRom2p7yU5bcCwpq';

    const txHex = `${txHexPrefix}01005e0100000001edd7a583fef5aabf265e6dca24452581a3cca2671a1fa6b4e404bccb6ff4c83b0000000000ffffffff01780f0000000000002200202120dcf53e62a4cc9d3843993aa2258bd14fbf911a4ea4cf4f3ac840f4170279000000000001012ba00f00000000000022002008da4d49c618c6a00dc86a962f9c452dc0151653d2630470dcf8375a9f6496a501030401000000010569522103a1c425fd9b169e6ab5ed3de596acb777ccae0cda3d91256238b5e739a3f14aae210222a76697605c890dc4365132f9ae0d351952a1aad7eecf78d9923766dbe74a1e21033b21c0758ffbd446204914fa1d1c5921e9f82c2671dac89737666aa9375973e953ae22060222a76697605c890dc4365132f9ae0d351952a1aad7eecf78d9923766dbe74a1e14502e31ca000000000000000014000000000000002206033b21c0758ffbd446204914fa1d1c5921e9f82c2671dac89737666aa9375973e9146700d77100000000000000001400000000000000220603a1c425fd9b169e6ab5ed3de596acb777ccae0cda3d91256238b5e739a3f14aae14c2d0eb0a000000000000000014000000000000000000`;

    const keyProviderNock = nock(keyProviderUrl)
      .get(`/key/${userPub}`)
      .query({ source: 'user' })
      .reply(200, {
        prv: 'xprv9s21ZrQH143K2ZbYmTE75wsdaTsiSgsajJnooSi1wBieWRwQ89xSBwAYK1VJR795Y8XFCCXYHHs4sk2Heg6dkX3CHMBq5bw8DwBWByWx883',
        pub: userPub,
        source: 'user',
        type: 'independent',
      });

    const response = await agent
      .post(`/api/tbtc/multisig/sign`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        source: 'user',
        pub: userPub,
        txPrebuild: { txHex },
        walletPubs: [userPub, backupPub, bitgoPub],
      });

    response.status.should.equal(200);
    // BitGoPsbt path returns { txHex } (signed PSBT hex), not { halfSigned }
    response.body.should.have.property('txHex');
    response.body.txHex.should.startWith(txHexPrefix);

    keyProviderNock.done();
  });
});

describe('signMultisigTransaction — external signing mode', () => {
  let app: express.Application;
  let agent: request.SuperAgentTest;
  let coinStub: sinon.SinonStub;

  const keyProviderUrl = 'http://key-provider.invalid';
  const accessToken = 'test-token';

  const txHexPrefix = '70736274ff';
  const txHex = `${txHexPrefix}01000000`;
  const userPub =
    'xpub661MyMwAqRbcF3g1sUm7T5pN8ViCr9bS6XiQbq7dVXFdPEGYfhGgjjV2AFxTYVWik29y7NHmCZjWYDkt4RGw57HNYpHnoHeeqJV6s8hwcsV';

  const utxoCoinStub = {
    getFamily: () => CoinFamily.BTC,
    getFullName: () => 'Test Bitcoin',
  } as unknown as BaseCoin;

  const unsupportedCoinStub = {
    getFamily: () => CoinFamily.XRP,
    getFullName: () => 'Test XRP',
  } as unknown as BaseCoin;

  before(() => {
    nock.disableNetConnect();
    nock.enableNetConnect('127.0.0.1');

    app = advancedWalletManagerApp({
      appMode: AppMode.ADVANCED_WALLET_MANAGER,
      signingMode: SigningMode.EXTERNAL,
      port: 0,
      bind: 'localhost',
      timeout: 60000,
      httpLoggerFile: '',
      keyProviderUrl,
      tlsMode: TlsMode.DISABLED,
      clientCertAllowSelfSigned: true,
    });
    agent = request.agent(app);
  });

  afterEach(() => {
    nock.cleanAll();
    coinStub.restore();
  });

  it('should call POST /sign for UTXO coin and not call GET /key/:pub', async () => {
    coinStub = sinon.stub(coinFactory, 'getCoin').resolves(utxoCoinStub);
    const signedPsbt = `${txHexPrefix}signed`;

    const signNock = nock(keyProviderUrl)
      .post('/sign', { pub: userPub, source: 'user', signablePayload: txHex, algorithm: 'ecdsa' })
      .reply(200, { signature: signedPsbt });
    const getKeyNock = nock(keyProviderUrl).get(`/key/${userPub}`).reply(200, {});

    const response = await agent
      .post(`/api/tbtc/multisig/sign`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ source: 'user', pub: userPub, txPrebuild: { txHex } });

    response.status.should.equal(200);
    response.body.should.have.property('txHex', signedPsbt);
    signNock.done();
    getKeyNock.isDone().should.equal(false);
  });

  it('should fall through to local path for unsupported coin in external mode', async () => {
    coinStub = sinon.stub(coinFactory, 'getCoin').resolves(unsupportedCoinStub);

    const signNock = nock(keyProviderUrl).post('/sign').reply(200, {});
    nock(keyProviderUrl).get(`/key/${userPub}`).query({ source: 'user' }).reply(200, {
      prv: 'xprv9s21ZrQH143K2ZbYmTE75wsdaTsiSgsajJnooSi1wBieWRwQ89xSBwAYK1VJR795Y8XFCCXYHHs4sk2Heg6dkX3CHMBq5bw8DwBWByWx883',
      pub: userPub,
      source: 'user',
      type: 'independent',
    });

    await agent
      .post(`/api/hxrp/multisig/sign`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ source: 'user', pub: userPub, txPrebuild: { txHex } });

    /** assert that /sign endpoint is not called */
    signNock.isDone().should.equal(false);
  });

  it('should return 500 for invalid source in external mode on UTXO coin', async () => {
    coinStub = sinon.stub(coinFactory, 'getCoin').resolves(utxoCoinStub);

    const response = await agent
      .post(`/api/tbtc/multisig/sign`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ source: 'bitgo', pub: userPub, txPrebuild: { txHex } });

    response.status.should.equal(500);
  });

  describe('ETH external signing', () => {
    const mockOperationHash = '0xabcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890';
    const mockSignature =
      '0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef12';
    const mockExpireTime = 1735689600;

    const ethCoinStub = {
      getFamily: () => CoinFamily.ETH,
      getFullName: () => 'Test Ethereum',
      getChain: () => 'hteth',
      getDefaultExpireTime: sinon.stub().returns(mockExpireTime),
      getOperationSha3ForExecuteAndConfirm: sinon.stub().returns(mockOperationHash),
    } as unknown as BaseCoin;

    const txPrebuild = {
      recipients: [{ amount: '10000', address: '0xe9cbfdf9e02f4ee37ec81683a4be934b4eecc295' }],
      nextContractSequenceId: 5,
      gasLimit: 200000,
      eip1559: { maxPriorityFeePerGas: '599413988', maxFeePerGas: '23556954878' },
      isBatch: false,
    };

    const transactionDetails = {
      coin: 'hteth',
      recipients: txPrebuild.recipients,
      expireTime: mockExpireTime,
      contractSequenceId: txPrebuild.nextContractSequenceId,
    };

    it('should call POST /sign with operationHash, transaction details and return halfSigned', async () => {
      coinStub = sinon.stub(coinFactory, 'getCoin').resolves(ethCoinStub);

      const signNock = nock(keyProviderUrl)
        .post('/sign', {
          pub: userPub,
          source: 'user',
          signablePayload: mockOperationHash,
          algorithm: 'ecdsa',
          ...transactionDetails,
        })
        .reply(200, { signature: mockSignature });

      const getKeyNock = nock(keyProviderUrl).get(`/key/${userPub}`).reply(200, {});

      const response = await agent
        .post(`/api/hteth/multisig/sign`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ source: 'user', pub: userPub, txPrebuild });

      response.status.should.equal(200);
      response.body.should.have.property('halfSigned');
      response.body.halfSigned.should.have.property('recipients');
      response.body.halfSigned.should.have.property('expireTime', mockExpireTime);
      response.body.halfSigned.should.have.property(
        'contractSequenceId',
        txPrebuild.nextContractSequenceId,
      );
      response.body.halfSigned.should.have.property('operationHash', mockOperationHash);
      response.body.halfSigned.should.have.property('signature', mockSignature);
      response.body.halfSigned.should.have.property('isBatch', txPrebuild.isBatch);

      signNock.done();

      /** Validate that the signing was done outside of the app: External Mode */
      getKeyNock.isDone().should.equal(false);
    });

    it('should return error when recipients missing from txPrebuild', async () => {
      coinStub = sinon.stub(coinFactory, 'getCoin').resolves(ethCoinStub);
      const { recipients: __, ...txPrebuildWithoutRecipients } = txPrebuild;

      const response = await agent
        .post(`/api/hteth/multisig/sign`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ source: 'user', pub: userPub, txPrebuild: txPrebuildWithoutRecipients });

      response.status.should.equal(500);
      response.body.details.should.match(/recipients, nextContractSequenceId/);
    });

    it('should successfully sign when nextContractSequenceId is 0', async () => {
      coinStub = sinon.stub(coinFactory, 'getCoin').resolves(ethCoinStub);

      const txPrebuildWithZeroSequenceId = {
        ...txPrebuild,
        nextContractSequenceId: 0,
      };

      const signNock = nock(keyProviderUrl)
        .post('/sign', {
          pub: userPub,
          source: 'user',
          signablePayload: mockOperationHash,
          algorithm: 'ecdsa',
          ...transactionDetails,
          contractSequenceId: 0,
        })
        .reply(200, { signature: mockSignature });

      const getKeyNock = nock(keyProviderUrl).get(`/key/${userPub}`).reply(200, {});

      const response = await agent
        .post(`/api/hteth/multisig/sign`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ source: 'user', pub: userPub, txPrebuild: txPrebuildWithZeroSequenceId });

      response.status.should.equal(200);
      response.body.should.have.property('halfSigned');
      response.body.halfSigned.should.have.property('contractSequenceId', 0);

      signNock.done();
      getKeyNock.isDone().should.equal(false);
    });

    it('should return error when keyProvider sign fails', async () => {
      coinStub = sinon.stub(coinFactory, 'getCoin').resolves(ethCoinStub);

      nock(keyProviderUrl)
        .post('/sign', {
          pub: userPub,
          source: 'user',
          signablePayload: mockOperationHash,
          algorithm: 'ecdsa',
          ...transactionDetails,
        })
        .reply(500, { error: 'KMS unavailable' });

      const response = await agent
        .post(`/api/hteth/multisig/sign`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ source: 'user', pub: userPub, txPrebuild });

      response.status.should.equal(500);
    });

    describe('operation hash recomputation', function () {
      const recipient = txPrebuild.recipients[0];

      async function signWithRealCoin(coinName: string, recipients: Record<string, unknown>[]) {
        const coin = await coinFactory.getCoin(coinName, new BitGoAPI({ env: 'test' }));
        coinStub = sinon.stub(coinFactory, 'getCoin').resolves(coin);
        if (!isEthLikeCoin(coin)) {
          throw new Error(`${coinName} is not an ETH-like coin`);
        }

        let signParams: SignParams | undefined;
        nock(keyProviderUrl)
          .post('/sign', (body) => {
            signParams = SignParamsSchema.strict().parse(body);
            return true;
          })
          .reply(200, { signature: mockSignature });

        const response = await agent
          .post(`/api/${coinName}/multisig/sign`)
          .set('Authorization', `Bearer ${accessToken}`)
          .send({ source: 'user', pub: userPub, txPrebuild: { ...txPrebuild, recipients } });
        response.status.should.equal(200);

        if (
          !signParams?.recipients ||
          signParams.expireTime === undefined ||
          signParams.contractSequenceId === undefined
        ) {
          throw new Error('transaction details missing from /sign request');
        }

        const recomputedHash = coin.getOperationSha3ForExecuteAndConfirm(
          signParams.recipients,
          signParams.expireTime,
          signParams.contractSequenceId,
        );
        return { signParams, recomputedHash };
      }

      it('should send details matching the signed hash for a native coin', async function () {
        const recipientWithData = { ...recipient, data: '0xa9059cbb' };
        const { signParams, recomputedHash } = await signWithRealCoin('hteth', [
          { ...recipientWithData, unrelated: 'field' },
        ]);

        recomputedHash.should.equal(signParams.signablePayload);
        signParams.should.have.property('coin', 'hteth');
        signParams.should.have.property('recipients').which.deepEqual([recipientWithData]);
        signParams.should.not.have.property('tokenContractAddress');
      });

      it('should include the token contract address for a token', async function () {
        const token = 'hterc18dp';
        const { signParams, recomputedHash } = await signWithRealCoin(token, [recipient]);

        recomputedHash.should.equal(signParams.signablePayload);
        signParams.should.have.property('coin', token);
        signParams.should.have.property('recipients').which.deepEqual([recipient]);
        const tokenConfig = coins.get(token);
        if (!('contractAddress' in tokenConfig)) {
          throw new Error(`${token} has no contract address`);
        }
        signParams.should.have.property('tokenContractAddress', tokenConfig.contractAddress);
      });
    });
  });
});
